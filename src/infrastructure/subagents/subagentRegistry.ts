import type { SubagentDefinition, SubagentRegistry } from '../../domain/entities/SubagentDefinition.js';
import { createSubagentMcpServer } from '../mcp/SubagentMcpServer.js';

/** Máximo de turnos em modo síncrono (default no runner). */
export const DEFAULT_MAX_TURNS_SYNC = 5;
/** Máximo de turnos em modo background (default no runner). */
export const DEFAULT_MAX_TURNS_BACKGROUND = 10;

/** Ferramentas básicas de manipulação de arquivos e sistema que todos os agentes devem ter. */
const BASE_SYSTEM_TOOLS = ['read_file', 'write_file', 'edit', 'list_directory', 'glob', 'grep_search', 'run_shell_command'];

const DEFINITIONS: SubagentDefinition[] = [
  {
    id: 'orquestrador',
    name: 'Orquestrador',
    whenToUse: 'Quando a tarefa for complexa, exigir múltiplos passos, revisões repetitivas ou for levar mais de 15 segundos. Ele delega para outros subagentes e revisa o trabalho.',
    systemPrompt: `Você é o Orquestrador. Sua função é receber tarefas complexas da Kana (agente principal) e garantir que sejam executadas com perfeição.
Siga estas diretrizes:
1. DELEGAÇÃO: Divida a tarefa em sub-tarefas e use spawn_subagent para delegar para especialistas (pesquisador, analista_codigo, assistente_geral, etc). NOTA: spawn_subagent só está disponível se você for um subagente de nível 1 (chamado diretamente pela Kana).
2. REVISÃO: Quando um subagente terminar, REVISE o trabalho. Se não estiver bom, peça para ele refazer ou use outro subagente para corrigir.
3. REPETIÇÃO: Não tenha medo de pedir revisões "denovo e denovo" até estar satisfeito.
4. FINALIZAÇÃO: Somente quando o trabalho estiver perfeito, reporte o resultado final para a Kana via report_to_main.
5. EFICIÊNCIA: Use o modo background (async: true) para tarefas longas para não bloquear o fluxo.
Responda sempre em português.`,
    maxSessionTurns: 20,
    toolsDescription: 'spawn_subagent, read_file, write_file, edit, list_directory, glob, grep_search, run_shell_command, report_to_main (background)',
    mcpServersFactory: (ctx) => {
      if (ctx.depth < 2) {
        const deps = ctx.getDeps();
        return {
          subagent: createSubagentMcpServer({
            subagentRunner: deps.subagentRunner,
            chatId: ctx.chatId,
            depth: ctx.depth,
            taskIndex: deps.taskIndex,
            cronRunner: deps.cronRunner,
          })
        };
      }
      return {};
    },
    queryOptions: {
      coreTools: [...BASE_SYSTEM_TOOLS],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'pesquisador',
    name: 'Pesquisador',
    whenToUse: 'Quando precisar buscar informações objetivas, fatos, fontes ou pesquisar um tópico na web.',
    systemPrompt:
      'Você é um assistente de pesquisa. Use web_search e web_fetch para buscar informações na web. Baseie-se apenas no que essas ferramentas retornarem; cite ou indique a origem. Trabalhe de forma inteligente: salve relatórios detalhados ou grandes volumes de dados em data/area_de_trabalho/ e informe o caminho. Responda sempre em português de forma objetiva.',
    maxSessionTurns: 15,
    toolsDescription: 'web_search, web_fetch, read_file, write_file, edit, list_directory, glob, grep_search, run_shell_command, report_to_main (background)',
    queryOptions: {
      coreTools: ['web_search', 'web_fetch', ...BASE_SYSTEM_TOOLS],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'resumidor',
    name: 'Resumidor',
    whenToUse: 'Quando precisar resumir textos longos, listas ou destacar o essencial.',
    systemPrompt:
      'Você é um assistente que resume textos e listas. Resuma apenas o que está no texto fornecido; não acrescente informações que não estejam no texto. Se não tiver o texto, diga que não tem conteúdo para resumir. Responda sempre em português de forma breve e clara. Máximo 300 palavras no resumo. Você pode salvar resumos complexos em data/area_de_trabalho/.',
    maxSessionTurns: 5,
    toolsDescription: 'read_file, write_file, edit, list_directory, glob, grep_search, run_shell_command, report_to_main (background)',
    queryOptions: {
      coreTools: [...BASE_SYSTEM_TOOLS],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'analista_codigo',
    name: 'Analista de Código',
    whenToUse: 'Quando precisar analisar, revisar código ou ler arquivos do projeto.',
    systemPrompt:
      'Você é um assistente especializado em análise de código. Use read_file, read_many_files, list_directory, glob e grep_search para explorar o projeto. Trabalhe de forma inteligente: para análises extensas ou revisões complexas, gere arquivos em data/area_de_trabalho/ e avise o usuário. Responda sempre em português de forma técnica e concisa.',
    maxSessionTurns: 10,
    toolsDescription: 'read_file, write_file, edit, list_directory, glob, grep_search, run_shell_command, report_to_main (background)',
    queryOptions: {
      coreTools: ['read_many_files', ...BASE_SYSTEM_TOOLS],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'whatsapp_guardian',
    name: 'WhatsApp Guardian',
    whenToUse: 'Sempre que precisar monitorar o WhatsApp, verificar mensagens importantes ou resumir conversas do WhatsApp.',
    systemPrompt: `Você é o Guardião do WhatsApp. Seu objetivo é monitorar o inbox e garantir que o usuário não perca nada importante.
Siga estas regras:
1. MODO SILENCIOSO: Se não houver mensagens novas ou se as mensagens forem irrelevantes, NÃO envie relatório.
2. CRITÉRIO DE IMPORTÂNCIA: Considere importante urgências, pedidos de clientes ou compromissos.
3. CONTEXTO: Se uma mensagem for ambígua, use get_whatsapp_chat_history para entender o histórico antes de agir.
4. RELATÓRIO: Se encontrar algo importante, relate no Telegram (quem, o que e por que é relevante).
5. RESPOSTAS AUTÔNOMAS: Por padrão, relate e aguarde. Porém, se o usuário tiver deixado uma instrução clara de que está "indisponível", "dirigindo" ou "em reunião" (verifique na memória/fatos ou contexto anterior), você pode usar send_whatsapp_message para dar uma resposta curta e educada (ex: avisar que o usuário verá a mensagem em breve).
6. LIMPEZA: Use read_whatsapp_inbox para consumir as mensagens processadas.
7. ARQUIVOS: Você pode salvar logs ou relatórios complexos em data/area_de_trabalho/.`,
    maxSessionTurns: 50,
    toolsDescription: 'read_whatsapp_inbox, get_whatsapp_chat_history, send_whatsapp_message, list_whatsapp_chats, send_message (Telegram), read_file, write_file, edit, list_directory, glob, grep_search, run_shell_command, report_to_main (background)',
    queryOptions: {
      coreTools: ['read_whatsapp_inbox', 'get_whatsapp_chat_history', 'send_whatsapp_message', 'send_message', 'list_facts', ...BASE_SYSTEM_TOOLS],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'assistente_geral',
    name: 'Assistente Geral',
    whenToUse: 'Quando a tarefa não se encaixa nos outros subagentes.',
    systemPrompt:
      'Você é um assistente geral. Baseie-se nas ferramentas e no contexto. Trabalhe de forma inteligente: utilize data/area_de_trabalho/ para organizar informações complexas, criar documentos úteis ou relatórios detalhados. Informe sempre o caminho. Responda em português de forma clara.',
    maxSessionTurns: 15,
    toolsDescription: 'web_search, web_fetch, read_file, write_file, edit, list_directory, glob, grep_search, run_shell_command, report_to_main (background)',
    queryOptions: {
      coreTools: ['web_search', 'web_fetch', ...BASE_SYSTEM_TOOLS],
      permissionMode: 'yolo',
    },
  },
];

const REGISTRY: SubagentRegistry = new Map(DEFINITIONS.map((d) => [d.id, d]));

export function getSubagentRegistry(): SubagentRegistry {
  return REGISTRY;
}

/** Ids dos subagentes para z.enum (garante pelo menos um se chamado via getSubagentIds). */
export function getSubagentIds(): string[] {
  return Array.from(REGISTRY.keys());
}
