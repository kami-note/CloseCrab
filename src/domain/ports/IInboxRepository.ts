import type { InboxMessage } from '../entities/InboxMessage.js';

/**
 * Porta do repositório de inbox: a IA lê daqui via MCP.
 */
export interface IInboxRepository {
  /**
   * Adiciona uma mensagem ao inbox do chat.
   */
  push(chatId: string, message: Omit<InboxMessage, 'timestamp'>): void;

  /**
   * Lê e remove todas as mensagens do inbox do chat (para a IA consumir).
   */
  getAndClear(chatId: string): InboxMessage[];
}
