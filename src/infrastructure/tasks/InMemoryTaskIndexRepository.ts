import type { IndexedTask } from '../../domain/entities/IndexedTask.js';
import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';

export class InMemoryTaskIndexRepository implements ITaskIndexRepository {
  private readonly tasks = new Map<string, IndexedTask>();

  add(task: IndexedTask): void {
    this.tasks.set(task.id, { ...task });
  }

  get(id: string): IndexedTask | undefined {
    const t = this.tasks.get(id);
    return t ? { ...t } : undefined;
  }

  listByStatus(status: IndexedTask['status']): IndexedTask[] {
    return Array.from(this.tasks.values()).filter((t) => t.status === status).map((t) => ({ ...t }));
  }

  listByChat(chatId: string): IndexedTask[] {
    return Array.from(this.tasks.values())
      .filter((t) => t.chatId === chatId)
      .map((t) => ({ ...t }));
  }

  listAll(): IndexedTask[] {
    return Array.from(this.tasks.values()).map((t) => ({ ...t }));
  }

  updateStatus(
    id: string,
    status: IndexedTask['status'],
    extra?: { startedAt?: number; completedAt?: number }
  ): void {
    const t = this.tasks.get(id);
    if (!t) return;
    t.status = status;
    if (extra?.startedAt != null) t.startedAt = extra.startedAt;
    if (extra?.completedAt != null) t.completedAt = extra.completedAt;
  }

  cancel(id: string): boolean {
    const t = this.tasks.get(id);
    if (!t) return false;
    t.status = 'cancelled';
    return true;
  }

  listScheduled(): IndexedTask[] {
    return Array.from(this.tasks.values())
      .filter((t) => t.status === 'scheduled' && (t.kind === 'cron' || t.kind === 'at'))
      .map((t) => ({ ...t }));
  }

  listRunning(): IndexedTask[] {
    return this.listByStatus('running');
  }
}
