import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { InboxMessage } from '../../domain/entities/InboxMessage.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';

/**
 * Decorator that audits inbox push. Actor is the chatId/source of the message.
 */
export class AuditingInboxRepository implements IInboxRepository {
  constructor(
    private readonly inner: IInboxRepository,
    private readonly audit: IAuditLogger
  ) {}

  push(chatId: string, message: Omit<InboxMessage, 'timestamp'>): void {
    this.inner.push(chatId, message);
    this.audit
      .log({
        action: 'inbox.push',
        resource: 'inbox',
        resourceId: chatId,
        actor: message.userId ?? chatId,
        details: {
          textLength: message.text?.length ?? 0,
          username: message.username,
        },
      })
      .catch(() => {});
  }

  getAndClear(chatId: string): InboxMessage[] {
    return this.inner.getAndClear(chatId);
  }
}
