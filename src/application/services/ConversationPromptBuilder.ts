import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';
import type { FactualMemoryEntry } from '../../domain/entities/FactualMemoryEntry.js';
import type { SubagentRegistry } from '../../domain/entities/SubagentDefinition.js';

/** Opções extras para o prompt: memória factual e bloco de resumo (contexto compactado). */
export interface BuildPromptOptions {
  factualMemory?: FactualMemoryEntry[];
  /** Aviso quando há mais fatos que o injetado (ex.: "Há mais fatos; use list_facts buscar."). */
  factualMemoryHint?: string;
  summaryBlock?: string;
}

function formatHistory(turns: ConversationTurn[]): string {
  if (turns.length === 0) return '';
  const lines = turns.map((t) => {
    const who = t.role === 'user' ? 'U' : 'A';
    return `${who}: ${t.content}`;
  });
  return `Histórico recente:\n${lines.join('\n')}\n\n---\n\n`;
}

function formatFactualMemory(entries: FactualMemoryEntry[], hint?: string): string {
  if (entries.length === 0) return '';
  const lines = entries.map((e) => (e.category ? `- [${e.category}] ${e.fact}` : `- ${e.fact}`));
  const block = `Memória factual:\n${lines.join('\n')}`;
  const suffix = hint ? `\n${hint}` : '';
  return `${block}${suffix}\n\n---\n\n`;
}

function buildSubagentBlock(registry: SubagentRegistry): string {
  const lines = Array.from(registry.entries()).map(([id, d]) => {
    return `  - ${id}: ${d.whenToUse}`;
  });
  return lines.length > 0 ? `\nSubagentes (spawn_subagent):\n${lines.join('\n')}\n` : '';
}

const TELEGRAM_FORMAT = `Responda no Telegram, texto simples, sem Markdown (nada de **, \`, etc.). Seja conciso.`;

const WORKSPACE_INTELLIGENCE = `Trabalhe de forma inteligente: use data/area_de_trabalho/ para gerar relatórios, organizar dados complexos ou quando um arquivo for mais prático que texto longo. Informe sempre o caminho.`;

const ANTI_HALLUCINATION = `Baseie-se apenas no histórico e ferramentas (read_inbox, list_scheduled, etc.). Não invente dados.`;

const INBOX_BASE = (chatId: string) =>
  `Responda em português. ${TELEGRAM_FORMAT} ${WORKSPACE_INTELLIGENCE} ${ANTI_HALLUCINATION} Mensagens novas no inbox. Use read_inbox(chat_id="${chatId}"), depois send_message ou send_sticker.`;

const CRONJOB_INSTRUCTIONS = `MCP cronjob: agende com schedule_cron ou schedule_at; veja com list_scheduled.`;

const DELEGATION_RULE = `REGRAS DE DELEGAÇÃO: Se uma tarefa for levar mais de 15 segundos ou for complexa/repetitiva (ex: revisão extensa de código, pesquisa profunda), VOCÊ NÃO DEVE EXECUTAR. Use spawn_subagent(subagent_id='orquestrador', prompt, async=true). O Orquestrador vai gerenciar outros subagentes e te reportar quando terminar.`;

const SUBAGENT_INSTRUCTIONS = `Use spawn_subagent para tarefas complexas. async:true para background (report_to_main).`;

const CHAT_ID_SUFFIX = (chatId: string) => ` Chat ID: ${chatId}.`;

function buildInboxPrompt(chatId: string, subagentBlock: string): string {
  return [INBOX_BASE(chatId), CRONJOB_INSTRUCTIONS, subagentBlock, SUBAGENT_INSTRUCTIONS, DELEGATION_RULE, CHAT_ID_SUFFIX(chatId)].join(
    ' '
  );
}

/**
 * Single Responsibility: montar o prompt da conversa (memória factual + resumo + histórico + instruções do inbox).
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
