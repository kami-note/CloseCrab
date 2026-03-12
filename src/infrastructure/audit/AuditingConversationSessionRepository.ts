import type { IConversationSessionRepository } from '../../domain/ports/IConversationSessionRepository.js';
import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';

/**
 * Decorator that audits session append and markLastAssistantReadAt.
 */
export class AuditingConversationSessionRepository implements IConversationSessionRepository {
  constructor(
    private readonly inner: IConversationSessionRepository,
    private readonly audit: IAuditLogger
  ) {}

  async getRecent(chatId: string, limit: number): Promise<ConversationTurn[]> {
    return this.inner.getRecent(chatId, limit);
  }

  async append(chatId: string, turn: ConversationTurn): Promise<void> {
    await this.inner.append(chatId, turn);
    const actor = turn.role === 'user' ? chatId : 'assistant';
    await this.audit.log({
      action: 'session.append',
      resource: 'conversation_session',
      resourceId: chatId,
      actor,
      details: {
        role: turn.role,
        contentLength: turn.content?.length ?? 0,
        sentAt: turn.sentAt,
      },
    });
  }

  async markLastAssistantReadAt(chatId: string, readAt: number): Promise<void> {
    await this.inner.markLastAssistantReadAt(chatId, readAt);
    await this.audit.log({
      action: 'session.mark_read',
      resource: 'conversation_session',
      resourceId: chatId,
      actor: chatId,
      details: { readAt },
    });
  }
}
