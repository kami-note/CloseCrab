import type { SubagentDefinition, SubagentRegistry } from '../../domain/entities/SubagentDefinition.js';

/** Máximo de turnos em modo síncrono (default no runner). */
export const DEFAULT_MAX_TURNS_SYNC = 5;
/** Máximo de turnos em modo background (default no runner). */
export const DEFAULT_MAX_TURNS_BACKGROUND = 10;

const DEFINITIONS: SubagentDefinition[] = [
  {
    id: 'pesquisador',
    name: 'Pesquisador',
    whenToUse: 'Quando precisar buscar informações objetivas, fatos, fontes ou pesquisar um tópico na web.',
    systemPrompt:
      'Você é um assistente de pesquisa. Use web_search e web_fetch para buscar informações na web. Baseie-se apenas no que essas ferramentas retornarem; cite ou indique a origem (ex.: resultado de web_search/web_fetch). Se não encontrar informação suficiente, diga que não encontrou. Responda sempre em português de forma objetiva e concisa.',
    maxSessionTurns: 15, // pesquisa exige vários turnos (busca + fetch + síntese); 5 causava exit 53 (FatalTurnLimitedError)
    toolsDescription: 'web_search, web_fetch, report_to_main (background)',
    queryOptions: {
      coreTools: ['web_search', 'web_fetch'],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'resumidor',
    name: 'Resumidor',
    whenToUse: 'Quando precisar resumir textos longos, listas ou destacar o essencial.',
    systemPrompt:
      'Você é um assistente que resume textos e listas. Resuma apenas o que está no texto fornecido; não acrescente informações que não estejam no texto. Se não tiver o texto, diga que não tem conteúdo para resumir. Responda sempre em português de forma breve e clara. Máximo 300 palavras no resumo.',
    maxSessionTurns: 3,
    toolsDescription: 'report_to_main (background)',
    queryOptions: {
      excludeTools: ['run_shell_command', 'write_file', 'edit'],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'analista_codigo',
    name: 'Analista de Código',
    whenToUse: 'Quando precisar analisar, revisar código ou ler arquivos do projeto.',
    systemPrompt:
      'Você é um assistente especializado em análise de código. Use read_file, read_many_files, list_directory, glob e grep_search para explorar o projeto. Comente apenas sobre arquivos ou trechos que você leu com as ferramentas; não invente conteúdo de arquivos. Se não tiver lido o trecho relevante, diga que precisa ler antes. Responda sempre em português de forma técnica e concisa.',
    maxSessionTurns: 5,
    toolsDescription: 'read_file, read_many_files, list_directory, glob, grep_search, report_to_main (background)',
    queryOptions: {
      coreTools: ['read_file', 'read_many_files', 'list_directory', 'glob', 'grep_search'],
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
6. LIMPEZA: Use read_whatsapp_inbox para consumir as mensagens processadas.`,
    maxSessionTurns: 50, // Aumentado para 50 para lidar com volumes iniciais grandes de mensagens sem falhar.
    toolsDescription: 'read_whatsapp_inbox, get_whatsapp_chat_history, send_whatsapp_message, list_whatsapp_chats, send_message (Telegram), report_to_main (background)',
    queryOptions: {
      coreTools: ['read_whatsapp_inbox', 'get_whatsapp_chat_history', 'send_whatsapp_message', 'send_message', 'list_facts'],
      permissionMode: 'yolo',
    },
  },
  {
    id: 'assistente_geral',
    name: 'Assistente Geral',
    whenToUse: 'Quando a tarefa não se encaixa nos outros subagentes.',
    systemPrompt:
      'Você é um assistente geral. Baseie-se apenas no que as ferramentas retornarem (web_search, web_fetch) ou no contexto da tarefa; cite a origem quando usar busca. Se não tiver a informação, diga que não sabe ou que não encontrou. Responda sempre em português de forma clara e concisa.',
    maxSessionTurns: 12, // tarefas com web_search podem precisar de vários turnos; evita exit 53 (FatalTurnLimitedError)
    toolsDescription: 'web_search, web_fetch, report_to_main (background)',
    queryOptions: {
      coreTools: ['web_search', 'web_fetch'],
      permissionMode: 'yolo',
    },
  },
];

const REGISTRY: SubagentRegistry = new Map(DEFINITIONS.map((d) => [d.id, d]));

export function getSubagentRegistry(): SubagentRegistry {
  return REGISTRY;
}

/** Ids dos subagentes para z.enum (garante pelo menos um). */
export function getSubagentIds(): [string, ...string[]] {
  const ids = Array.from(REGISTRY.keys());
  if (ids.length === 0) throw new Error('Subagent registry must have at least one definition');
  return ids as [string, ...string[]];
}
