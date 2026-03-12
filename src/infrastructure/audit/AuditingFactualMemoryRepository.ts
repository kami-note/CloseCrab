import type { IFactualMemoryRepository } from '../../domain/ports/IFactualMemoryRepository.js';
import type { FactualMemoryEntry } from '../../domain/entities/FactualMemoryEntry.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';

/**
 * Decorator that audits factual memory add and remove.
 */
export class AuditingFactualMemoryRepository implements IFactualMemoryRepository {
  constructor(
    private readonly inner: IFactualMemoryRepository,
    private readonly audit: IAuditLogger
  ) {}

  async getForChat(chatId: string): Promise<FactualMemoryEntry[]> {
    return this.inner.getForChat(chatId);
  }

  async add(
    chatId: string,
    entry: Omit<FactualMemoryEntry, 'id' | 'createdAt'>
  ): Promise<FactualMemoryEntry> {
    const result = await this.inner.add(chatId, entry);
    await this.audit.log({
      action: 'factual_memory.add',
      resource: 'factual_memory',
      resourceId: chatId,
      actor: 'mcp',
      details: {
        entryId: result.id,
        category: entry.category,
        factLength: entry.fact?.length ?? 0,
      },
    });
    return result;
  }

  async searchByVector(chatId: string, vector: number[], limit: number): Promise<FactualMemoryEntry[]> {
    return this.inner.searchByVector(chatId, vector, limit);
  }

  async remove(chatId: string, entryId: string): Promise<boolean> {
    const removed = await this.inner.remove(chatId, entryId);
    if (removed) {
      await this.audit.log({
        action: 'factual_memory.remove',
        resource: 'factual_memory',
        resourceId: chatId,
        actor: 'mcp',
        details: { entryId },
      });
    }
    return removed;
  }
}
