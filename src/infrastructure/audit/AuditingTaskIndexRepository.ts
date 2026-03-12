import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';
import type { IndexedTask } from '../../domain/entities/IndexedTask.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';

/**
 * Decorator that audits task add, updateStatus, and cancel.
 */
export class AuditingTaskIndexRepository implements ITaskIndexRepository {
  constructor(
    private readonly inner: ITaskIndexRepository,
    private readonly audit: IAuditLogger
  ) {}

  add(task: IndexedTask): void {
    this.inner.add(task);
    this.audit
      .log({
        action: 'task.add',
        resource: 'task',
        resourceId: task.id,
        actor: task.chatId ?? 'system',
        details: {
          kind: task.kind,
          status: task.status,
          description: task.description,
        },
      })
      .catch(() => {});
  }

  get(id: string): IndexedTask | undefined {
    return this.inner.get(id);
  }

  listByStatus(status: IndexedTask['status']): IndexedTask[] {
    return this.inner.listByStatus(status);
  }

  listByChat(chatId: string): IndexedTask[] {
    return this.inner.listByChat(chatId);
  }

  listAll(): IndexedTask[] {
    return this.inner.listAll();
  }

  updateStatus(
    id: string,
    status: IndexedTask['status'],
    extra?: { startedAt?: number; completedAt?: number }
  ): void {
    const before = this.inner.get(id);
    this.inner.updateStatus(id, status, extra);
    this.audit
      .log({
        action: 'task.update_status',
        resource: 'task',
        resourceId: id,
        actor: before?.chatId ?? 'system',
        details: { previousStatus: before?.status, newStatus: status, ...extra },
      })
      .catch(() => {});
  }

  cancel(id: string): boolean {
    const task = this.inner.get(id);
    const cancelled = this.inner.cancel(id);
    if (cancelled && task) {
      this.audit
        .log({
          action: 'task.cancel',
          resource: 'task',
          resourceId: id,
          actor: task.chatId ?? 'system',
          details: {},
        })
        .catch(() => {});
    }
    return cancelled;
  }

  listScheduled(): IndexedTask[] {
    return this.inner.listScheduled();
  }

  listRunning(): IndexedTask[] {
    return this.inner.listRunning();
  }
}
