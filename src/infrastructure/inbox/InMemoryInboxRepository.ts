import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { InboxMessage } from '../../domain/entities/InboxMessage.js';

/**
 * Implementação em memória do repositório de inbox.
 */
export class InMemoryInboxRepository implements IInboxRepository {
  private readonly byChat = new Map<string, InboxMessage[]>();

  push(chatId: string, message: Omit<InboxMessage, 'timestamp'>): void {
    const list = this.byChat.get(chatId) ?? [];
    list.push({ ...message, timestamp: Date.now() });
    this.byChat.set(chatId, list);
  }

  getAndClear(chatId: string): InboxMessage[] {
    const list = this.byChat.get(chatId) ?? [];
    this.byChat.delete(chatId);
    return list;
  }
}
