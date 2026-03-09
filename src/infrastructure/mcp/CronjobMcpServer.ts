import { randomUUID } from 'node:crypto';
import cron from 'node-cron';
import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import type { IndexedTask } from '../../domain/entities/IndexedTask.js';
import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';
import type { ISubagentRunner } from '../../domain/ports/ISubagentRunner.js';
import type { CronRunnerService } from '../tasks/CronRunnerService.js';
import { createSpawnSubagentTool } from './SubagentMcpServer.js';

export interface CronjobMcpServerOptions {
  taskIndex: ITaskIndexRepository;
  cronRunner: CronRunnerService;
  /** Chat atual da sessão (para associar novas tarefas). */
  chatId: string;
  /** Runner de subagentes especializados (opcional). Se presente, a ferramenta spawn_subagent fica disponível. */
  subagentRunner?: ISubagentRunner;
  /** Envia texto ao chat. Necessário para subagentes em background reportarem o resultado. */
  sendToChat?: (text: string) => Promise<void>;
}

function formatTask(t: IndexedTask): string {
  const parts = [
    `id=${t.id}`,
    `kind=${t.kind}`,
    `status=${t.status}`,
    `description=${t.description}`,
  ];
  if (t.cronExpression) parts.push(`cron=${t.cronExpression}`);
  if (t.runAt != null) parts.push(`runAt=${new Date(t.runAt).toISOString()}`);
  if (t.chatId) parts.push(`chatId=${t.chatId}`);
  if (t.startedAt != null) parts.push(`startedAt=${new Date(t.startedAt).toISOString()}`);
  if (t.completedAt != null) parts.push(`completedAt=${new Date(t.completedAt).toISOString()}`);
  return parts.join(' | ');
}

function createSubagentTask(chatId: string, description: string): { id: string; task: IndexedTask } {
  const id = randomUUID();
  const now = Date.now();
  const task: IndexedTask = {
    id,
    kind: 'subagent',
    status: 'running',
    description,
    createdAt: now,
    startedAt: now,
    chatId,
  };
  return { id, task };
}

/**
 * Cria o MCP server de cronjob. A IA pode agendar tarefas (cron ou at),
 * listar o que está agendado/rodando e cancelar tarefas.
 */
export function createCronjobMcpServer(options: CronjobMcpServerOptions) {
  const { taskIndex, cronRunner, chatId, subagentRunner, sendToChat } = options;
  /** AbortControllers de subagentes em background; cancel_task chama abort() e remove. */
  const subagentAbortControllers = new Map<string, AbortController>();

  const scheduleCronTool = tool(
    'schedule_cron',
    'Agenda uma tarefa recorrente com expressão cron. Ex.: "0 9 * * *" = todo dia às 9h; "*/15 * * * *" = a cada 15 min. Use description para identificar a tarefa. Opcionalmente informe text para ser usado na execução (ex.: mensagem a enviar) e chat_id (padrão é o chat atual).',
    {
      cron_expression: z.string().describe('Expressão cron (ex.: 0 9 * * * para 9h todo dia)'),
      description: z.string().describe('Descrição da tarefa'),
      text: z.string().optional().describe('Texto ou prompt a usar na execução'),
      chat_id: z.string().optional().describe('Chat ao qual a tarefa pertence (opcional)'),
    },
    async (args) => {
      if (!cron.validate(args.cron_expression)) {
        return {
          content: [
            {
              type: 'text',
              text: `Expressão cron inválida: "${args.cron_expression}". Ex.: "0 9 * * *" (todo dia 9h), "*/15 * * * *" (a cada 15 min).`,
            },
          ],
        };
      }
      const id = randomUUID();
      const task: IndexedTask = {
        id,
        kind: 'cron',
        status: 'scheduled',
        description: args.description,
        cronExpression: args.cron_expression,
        payload: { action: 'send_to_chat', chatId: args.chat_id ?? chatId, text: args.text },
        createdAt: Date.now(),
        chatId: args.chat_id ?? chatId,
      };
      taskIndex.add(task);
      cronRunner.scheduleCron(task);
      const text = `Cron agendado: ${formatTask(task)}. Use cancel_task(id) para cancelar.`;
      return { content: [{ type: 'text', text }] };
    }
  );

  const scheduleAtTool = tool(
    'schedule_at',
    'Agenda uma tarefa para executar uma única vez em uma data/hora. Passe datetime em ISO (ex.: 2025-03-05T09:00:00) ou descrição como "em 1 hora". Para "em X" use description e opcionalmente text e chat_id.',
    {
      run_at_iso: z.string().optional().describe('Data/hora em ISO (ex.: 2025-03-05T09:00:00)'),
      run_in_minutes: z.number().optional().describe('Executar daqui a N minutos (alternativa a run_at_iso)'),
      description: z.string().describe('Descrição da tarefa'),
      text: z.string().optional().describe('Texto a usar na execução'),
      chat_id: z.string().optional().describe('Chat (opcional)'),
    },
    async (args) => {
      let runAt: number;
      if (args.run_at_iso) {
        runAt = new Date(args.run_at_iso).getTime();
        if (Number.isNaN(runAt)) {
          return { content: [{ type: 'text', text: 'Data/hora inválida. Use formato ISO (ex.: 2025-03-05T09:00:00).' }] };
        }
      } else if (args.run_in_minutes != null) {
        runAt = Date.now() + args.run_in_minutes * 60 * 1000;
      } else {
        return { content: [{ type: 'text', text: 'Informe run_at_iso ou run_in_minutes.' }] };
      }
      if (runAt <= Date.now()) {
        return { content: [{ type: 'text', text: 'A data/hora deve ser no futuro.' }] };
      }
      const id = randomUUID();
      const task: IndexedTask = {
        id,
        kind: 'at',
        status: 'scheduled',
        description: args.description,
        runAt,
        payload: { action: 'send_to_chat', chatId: args.chat_id ?? chatId, text: args.text },
        createdAt: Date.now(),
        chatId: args.chat_id ?? chatId,
      };
      taskIndex.add(task);
      cronRunner.scheduleAt(task);
      const text = `Tarefa agendada para ${new Date(runAt).toISOString()}: ${formatTask(task)}. Use cancel_task(id) para cancelar.`;
      return { content: [{ type: 'text', text }] };
    }
  );

  const listScheduledTool = tool(
    'list_scheduled',
    'Lista todas as tarefas agendadas (crons e execuções únicas "at") que ainda não rodaram. Útil para ver o que a IA colocou para rodar.',
    {},
    async () => {
      const list = taskIndex.listScheduled();
      const text =
        list.length === 0
          ? 'Nenhuma tarefa agendada.'
          : list.map((t) => formatTask(t)).join('\n');
      return { content: [{ type: 'text', text }] };
    }
  );

  const listRunningTool = tool(
    'list_running',
    'Lista tarefas/subagentes que estão rodando agora (em paralelo ou em execução).',
    {},
    async () => {
      const list = taskIndex.listRunning();
      const text =
        list.length === 0
          ? 'Nenhuma tarefa em execução.'
          : list.map((t) => formatTask(t)).join('\n');
      return { content: [{ type: 'text', text }] };
    }
  );

  const listTasksTool = tool(
    'list_tasks',
    'Lista todas as tarefas indexadas (agendadas, rodando, concluídas, canceladas). Opcionalmente filtre por chat_id.',
    { chat_id: z.string().optional().describe('Filtrar por chat (opcional)') },
    async (args) => {
      const list = args.chat_id ? taskIndex.listByChat(args.chat_id) : taskIndex.listAll();
      const text =
        list.length === 0
          ? 'Nenhuma tarefa.'
          : list.map((t) => formatTask(t)).join('\n');
      return { content: [{ type: 'text', text }] };
    }
  );

  const cancelTaskTool = tool(
    'cancel_task',
    'Cancela uma tarefa agendada ou em execução. Passe o id retornado por list_scheduled ou list_tasks.',
    { task_id: z.string().describe('Id da tarefa') },
    async (args) => {
      const task = taskIndex.get(args.task_id);
      if (!task) {
        return { content: [{ type: 'text', text: `Tarefa "${args.task_id}" não encontrada.` }] };
      }
      if (task.status === 'cancelled' || task.status === 'completed') {
        return { content: [{ type: 'text', text: `Tarefa já está ${task.status}.` }] };
      }
      if (task.kind === 'subagent') {
        const controller = subagentAbortControllers.get(args.task_id);
        if (controller) {
          controller.abort();
          subagentAbortControllers.delete(args.task_id);
        }
      }
      taskIndex.cancel(args.task_id);
      cronRunner.cancelScheduled(args.task_id);
      return { content: [{ type: 'text', text: `Tarefa ${args.task_id} cancelada.` }] };
    }
  );

  const registerSubagentTool = tool(
    'register_subagent',
    'Registra um subagente/tarefa que está rodando em paralelo. Use para indexar algo que a IA disparou (ex.: um subagente). Retorna o id para acompanhar. Marque como concluído com mark_subagent_completed quando terminar.',
    {
      description: z.string().describe('Descrição do que está rodando'),
      chat_id: z.string().optional().describe('Chat associado (opcional)'),
    },
    async (args) => {
      const { id, task } = createSubagentTask(args.chat_id ?? chatId, args.description);
      taskIndex.add(task);
      return {
        content: [
          {
            type: 'text',
            text: `Subagente registrado: ${formatTask(task)}. Use mark_subagent_completed(task_id) quando terminar.`,
          },
        ],
      };
    }
  );

  const markSubagentCompletedTool = tool(
    'mark_subagent_completed',
    'Marca um subagente (registrado com register_subagent) como concluído.',
    { task_id: z.string().describe('Id do subagente') },
    async (args) => {
      const task = taskIndex.get(args.task_id);
      if (!task) {
        return { content: [{ type: 'text', text: `Tarefa "${args.task_id}" não encontrada.` }] };
      }
      if (task.kind !== 'subagent') {
        return { content: [{ type: 'text', text: 'Só subagentes podem ser marcados com esta ferramenta.' }] };
      }
      if (task.status === 'completed') {
        return { content: [{ type: 'text', text: 'Subagente já estava concluído.' }] };
      }
      cronRunner.markCompleted(args.task_id);
      return { content: [{ type: 'text', text: `Subagente ${args.task_id} marcado como concluído.` }] };
    }
  );

  const spawnSubagentTool = subagentRunner
    ? createSpawnSubagentTool({
        subagentRunner,
        chatId,
        depth: 0, // Main agent chamando subagente é profundidade 0 -> 1
        taskIndex,
        cronRunner,
        sendToChat,
        abortControllers: subagentAbortControllers,
      })
    : undefined;

  const tools = [
    scheduleCronTool,
    scheduleAtTool,
    listScheduledTool,
    listRunningTool,
    listTasksTool,
    cancelTaskTool,
    registerSubagentTool,
    markSubagentCompletedTool,
    ...(spawnSubagentTool ? [spawnSubagentTool] : []),
  ] as Parameters<typeof createSdkMcpServer>[0]['tools'];

  return createSdkMcpServer({
    name: 'cronjob',
    version: '1.0.0',
    tools,
  });
}
