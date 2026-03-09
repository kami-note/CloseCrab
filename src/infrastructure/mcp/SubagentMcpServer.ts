import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import type { IndexedTask } from '../../domain/entities/IndexedTask.js';
import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';
import type { ISubagentRunner } from '../../domain/ports/ISubagentRunner.js';
import type { CronRunnerService } from '../tasks/CronRunnerService.js';
import { getSubagentIds } from '../subagents/subagentRegistry.js';

export interface SubagentMcpServerOptions {
  subagentRunner: ISubagentRunner;
  chatId: string;
  /** Profundidade atual da delegação. */
  depth: number;
  /** Repositório de tarefas para indexar a execução do subagente. */
  taskIndex: ITaskIndexRepository;
  /** Serviço para marcar conclusão. */
  cronRunner: CronRunnerService;
  /** Envia texto ao chat (necessário para reports em background). */
  sendToChat?: (text: string) => Promise<void>;
  /** Controllers para cancelamento. */
  abortControllers?: Map<string, AbortController>;
}

export function formatSubagentDescription(subagentId: string, prompt: string, maxLen = 80): string {
  const truncated = prompt.length > maxLen ? `${prompt.slice(0, maxLen)}...` : prompt;
  return `Subagente ${subagentId}: ${truncated}`;
}

export function createSubagentTask(chatId: string, description: string): { id: string; task: IndexedTask } {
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
 * Cria a ferramenta spawn_subagent.
 */
export function createSpawnSubagentTool(options: SubagentMcpServerOptions) {
  const { subagentRunner, chatId, depth, taskIndex, cronRunner, sendToChat, abortControllers } = options;
  const subagentIds = getSubagentIds();

  // Garante que z.enum não receba array vazio
  const subagentIdSchema = subagentIds.length > 0 
    ? z.enum(subagentIds as [string, ...string[]]).describe('Id do subagente')
    : z.string().describe('Id do subagente (nenhum disponível)');

  return tool(
    'spawn_subagent',
    `Cria e executa um subagente especializado. Subagentes: ${subagentIds.length > 0 ? subagentIds.join(', ') : 'nenhum disponível'}. Use o id que melhor atende à tarefa. async: true = background (resultado via report_to_main); sem async = síncrono (retorna texto completo).`,
    {
      subagent_id: subagentIdSchema,
      prompt: z.string().describe('Tarefa ou pergunta para o subagente'),
      async: z.boolean().optional().describe('Se true, roda em background; o subagente escolhe o que reportar via report_to_main'),
      timeout_seconds: z.number().optional().describe('Timeout em segundos (opcional)'),
    },
    async (args) => {
      // Early exit se não houver subagentes disponíveis
      if (subagentIds.length === 0) {
        return { content: [{ type: 'text', text: 'Erro: Nenhum subagente disponível no sistema no momento.' }] };
      }

      const { id: taskId, task } = createSubagentTask(chatId, formatSubagentDescription(args.subagent_id, args.prompt));
      taskIndex.add(task);
      const timeoutMs = args.timeout_seconds != null ? args.timeout_seconds * 1000 : undefined;
      const nextDepth = depth + 1;

      if (args.async) {
        if (!sendToChat) {
          return { content: [{ type: 'text', text: 'Modo async requer sendToChat configurado.' }] };
        }
        const abortController = new AbortController();
        if (abortControllers) abortControllers.set(taskId, abortController);

        subagentRunner.runInBackground(args.subagent_id, args.prompt, {
          timeoutMs,
          abortController,
          depth: nextDepth,
          chatId,
          onComplete: async (report, error) => {
            if (abortControllers) abortControllers.delete(taskId);
            const current = taskIndex.get(taskId);
            if (current?.status === 'cancelled') return;
            if (current?.status !== 'running') return;
            cronRunner.markCompleted(taskId);
            
            try {
              if (error) {
                await sendToChat(`Subagente concluiu com erro: ${error}${report ? `\n\nReport parcial: ${report}` : ''}`);
              } else if (report) {
                await sendToChat(report);
              }
            } catch (chatErr) {
              console.error(`[SubagentMcpServer] Erro ao enviar report ao chat (taskId: ${taskId}):`, chatErr);
            }
          },
        });
        return {
          content: [
            {
              type: 'text',
              text: `Subagente iniciado em background (id: ${taskId}). O resultado será enviado ao chat quando o subagente chamar report_to_main. Use list_running para acompanhar.`,
            },
          ],
        };
      }

      try {
        const result = await subagentRunner.run(args.subagent_id, args.prompt, {
          timeoutMs,
          depth: nextDepth,
          chatId
        });
        cronRunner.markCompleted(taskId);
        if (result.error) {
          return { content: [{ type: 'text', text: `Subagente falhou: ${result.error}` }] };
        }
        if (result.timedOut) {
          return { content: [{ type: 'text', text: `Subagente (timeout): ${result.text || '(sem resposta)'}` }] };
        }
        return { content: [{ type: 'text', text: result.text || '(sem resposta)' }] };
      } catch (err) {
        cronRunner.markCompleted(taskId);
        const msg = err instanceof Error ? err.message : String(err);
        return { content: [{ type: 'text', text: `Erro ao executar subagente: ${msg}` }] };
      }
    }
  );
}

/**
 * Cria o MCP server de subagentes (apenas ferramenta de spawn).
 */
export function createSubagentMcpServer(options: SubagentMcpServerOptions) {
  return createSdkMcpServer({
    name: 'subagent',
    version: '1.0.0',
    tools: [createSpawnSubagentTool(options)],
  });
}
