import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';
import type { FactualMemoryEntry } from '../../domain/entities/FactualMemoryEntry.js';
import type { SubagentRegistry } from '../../domain/entities/SubagentDefinition.js';

/** Opções extras para o prompt: memória factual e bloco de resumo (contexto compactado). */
export interface BuildPromptOptions {
  factualMemory?: FactualMemoryEntry[];
  /** Aviso quando há mais fatos que o injetado (ex.: "Há mais fatos; use list_facts para buscar."). */
  factualMemoryHint?: string;
  summaryBlock?: string;
}

function formatMeta(t: ConversationTurn): string {
  const parts: string[] = [];
  parts.push(`enviada em ${new Date(t.sentAt).toLocaleString('pt-BR')}`);
  if (t.readAt != null) {
    parts.push(`lida em ${new Date(t.readAt).toLocaleString('pt-BR')}`);
  }
  return parts.length > 0 ? ` (${parts.join('; ')})` : '';
}

function formatHistory(turns: ConversationTurn[]): string {
  if (turns.length === 0) return '';
  const lines = turns.map((t) => {
    const who = t.role === 'user' ? 'Usuário' : 'Assistente';
    const meta = formatMeta(t);
    return `${who}: ${t.content}${meta}`;
  });
  return `Histórico recente da conversa (use como contexto; datas indicam quando foi enviada e quando foi lida):\n${lines.join('\n')}\n\n---\n\n`;
}

function formatFactualMemory(entries: FactualMemoryEntry[], hint?: string): string {
  if (entries.length === 0) return '';
  const lines = entries.map((e) => (e.category ? `- [${e.category}] ${e.fact}` : `- ${e.fact}`));
  const block = `Memória factual (coisas que você já sabe sobre este chat/usuário; use para não repetir perguntas e manter coerência):\n${lines.join('\n')}`;
  const suffix = hint ? `\n${hint}` : '';
  return `${block}${suffix}\n\n---\n\n`;
}

function buildSubagentBlock(registry: SubagentRegistry): string {
  const lines = Array.from(registry.entries()).map(([id, d]) => {
    const tools = d.toolsDescription ? ` [tools: ${d.toolsDescription}]` : '';
    return `  - ${id}: ${d.whenToUse}${tools}`;
  });
  return lines.length > 0 ? `\nSubagentes disponíveis (spawn_subagent com subagent_id):\n${lines.join('\n')}\n` : '';
}

const TELEGRAM_FORMAT = `Formato das respostas: você está no Telegram. Escreva sempre em texto simples, sem Markdown (não use **, *, _, \`, listas com -/*, blocos de código em markdown, etc.). Use boa gramática em português e seja conciso: evite verbosidade e formatação desnecessária para economizar tokens e facilitar a leitura no celular.`;

const ANTI_HALLUCINATION = `Baseie suas respostas apenas no histórico da conversa e no retorno das ferramentas (read_inbox, list_scheduled, resultado de subagentes, etc.). Não invente conteúdo de mensagens, lembretes ou resultados. Se não tiver a informação necessária, use a ferramenta correspondente primeiro ou diga claramente que não sabe / não tem dados suficientes.`;

const INBOX_BASE = (chatId: string) =>
  `Responda sempre em português. ${TELEGRAM_FORMAT} ${ANTI_HALLUCINATION} Você tem mensagens novas no inbox. Use a ferramenta read_inbox com chat_id igual a "${chatId}" para ler o que o usuário enviou. Depois responda ao usuário e use a ferramenta send_message com o texto da sua resposta para enviar sua mensagem no Telegram. Se quiser enviar uma figurinha, use list_stickers (paginado; as mais usadas vêm primeiro) e depois send_sticker com o id escolhido. As figurinhas que você enviar ficam registradas no histórico (id, nome e sentimento), para você manter contexto nas próximas mensagens.`;

const CRONJOB_INSTRUCTIONS = `Você também tem o MCP cronjob: pode agendar lembretes com schedule_cron (expressão cron, ex. "0 9 * * *" para todo dia às 9h) ou schedule_at (uma vez em data/hora ou em X minutos); use list_scheduled e list_running para ver o que está agendado ou rodando; cancel_task para cancelar; register_subagent para indexar um subagente rodando em paralelo e mark_subagent_completed quando terminar.`;

const SUBAGENT_INSTRUCTIONS = `Use spawn_subagent com subagent_id e prompt. Use async: true para tarefas complexas ou demoradas: o subagente roda em background e escolhe o que reportar via report_to_main (evita poluir seu contexto); o resultado chega ao chat quando concluir. Sem async: executa de forma síncrona e retorna o texto completo.`;

const CHAT_ID_SUFFIX = (chatId: string) => ` Chat ID desta conversa: ${chatId}.`;

function buildInboxPrompt(chatId: string, subagentBlock: string): string {
  return [INBOX_BASE(chatId), CRONJOB_INSTRUCTIONS, subagentBlock, SUBAGENT_INSTRUCTIONS, CHAT_ID_SUFFIX(chatId)].join(
    ''
  );
}

/**
 * Single Responsibility: montar o prompt da conversa (memória factual + resumo + histórico + instruções do inbox).
 * Abstração permite trocar o formato ou a mensagem de sistema sem alterar o use case (Open/Closed).
 */
export interface IConversationPromptBuilder {
  build(chatId: string, recentTurns: ConversationTurn[], options?: BuildPromptOptions): string;
}

/**
 * Implementação que usa sliding window de turnos, memória factual opcional, resumo compactado e INBOX_PROMPT.
 */
export class ConversationPromptBuilder implements IConversationPromptBuilder {
  constructor(private readonly subagentRegistry?: SubagentRegistry) {}

  build(chatId: string, recentTurns: ConversationTurn[], options?: BuildPromptOptions): string {
    const subagentBlock = this.subagentRegistry ? buildSubagentBlock(this.subagentRegistry) : '';
    const prompt = buildInboxPrompt(chatId, subagentBlock);
    const parts: string[] = [];
    if (options?.factualMemory?.length) {
      parts.push(formatFactualMemory(options.factualMemory, options.factualMemoryHint));
    }
    if (options?.summaryBlock) {
      parts.push(options.summaryBlock);
    }
    const historyBlock = formatHistory(recentTurns);
    if (historyBlock) parts.push(historyBlock);
    parts.push(prompt);
    return parts.join('');
  }
}
