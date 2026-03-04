import type { ConversationTurn } from '../entities/ConversationTurn.js';

/**
 * Porta do repositório de histórico de conversa por chat.
 * Usado para sliding window: manter as últimas N trocas por chatId.
 * Persistência (ex.: em arquivo) permite manter contexto após reinício do bot.
 */
export interface IConversationSessionRepository {
  /**
   * Retorna as últimas N trocas do chat (mais recentes no final).
   */
  getRecent(chatId: string, limit: number): Promise<ConversationTurn[]>;

  /**
   * Adiciona um turno ao histórico do chat (com sentAt; readAt pode ser preenchido depois).
   */
  append(chatId: string, turn: ConversationTurn): Promise<void>;

  /**
   * Marca a última mensagem do assistente neste chat como "lida" no momento readAt
   * (ex.: quando o usuário envia a próxima mensagem, inferimos que leu a resposta anterior).
   */
  markLastAssistantReadAt(chatId: string, readAt: number): Promise<void>;
}
