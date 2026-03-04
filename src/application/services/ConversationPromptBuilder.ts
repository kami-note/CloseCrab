import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';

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

const INBOX_PROMPT = (chatId: string) =>
  `Responda sempre em português. Você tem mensagens novas no inbox. Use a ferramenta read_inbox com chat_id igual a "${chatId}" para ler o que o usuário enviou. Depois responda ao usuário e use a ferramenta send_message com o texto da sua resposta para enviar sua mensagem no Telegram. Se quiser enviar uma figurinha, use list_stickers (paginado; as mais usadas vêm primeiro) e depois send_sticker com o id escolhido. As figurinhas que você enviar ficam registradas no histórico (id, nome e sentimento), para você manter contexto nas próximas mensagens.
Você também tem o MCP cronjob: pode agendar lembretes com schedule_cron (expressão cron, ex. "0 9 * * *" para todo dia às 9h) ou schedule_at (uma vez em data/hora ou em X minutos); use list_scheduled e list_running para ver o que está agendado ou rodando; cancel_task para cancelar; register_subagent para indexar um subagente rodando em paralelo e mark_subagent_completed quando terminar. Chat ID desta conversa: ${chatId}.`;

/**
 * Single Responsibility: montar o prompt da conversa (histórico + instruções do inbox).
 * Abstração permite trocar o formato ou a mensagem de sistema sem alterar o use case (Open/Closed).
 */
export interface IConversationPromptBuilder {
  build(chatId: string, recentTurns: ConversationTurn[]): string;
}

/**
 * Implementação que usa sliding window de turnos e INBOX_PROMPT.
 */
export class ConversationPromptBuilder implements IConversationPromptBuilder {
  build(chatId: string, recentTurns: ConversationTurn[]): string {
    const historyBlock = formatHistory(recentTurns);
    return historyBlock ? `${historyBlock}${INBOX_PROMPT(chatId)}` : INBOX_PROMPT(chatId);
  }
}
