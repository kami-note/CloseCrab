import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'fs';
import { dirname } from 'path';
import type { IndexedTask } from '../../domain/entities/IndexedTask.js';
import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';

/**
 * Persiste tarefas em um arquivo JSON. Sobrevive a reinício; use reloadFromIndex()
 * no CronRunnerService na subida para reativar crons e "at" agendados.
 */
const PERSIST_DEBOUNCE_MS = 150;

export class FileTaskIndexRepository implements ITaskIndexRepository {
  private readonly tasks = new Map<string, IndexedTask>();
  private readonly filePath: string;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(filePath: string = './data/tasks.json') {
    this.filePath = filePath;
    this.load();
  }

  private load(): void {
    try {
      if (!existsSync(this.filePath)) return;
      const raw = readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as IndexedTask[];
      if (!Array.isArray(parsed)) return;
      for (const t of parsed) {
        if (t?.id && t?.kind && t?.status) {
          if (this.tasks.has(t.id)) {
            console.warn('FileTaskIndexRepository: id duplicado ignorado:', t.id);
          } else {
            this.tasks.set(t.id, t);
          }
        }
      }
    } catch (err) {
      console.warn('FileTaskIndexRepository: arquivo inválido ou inexistente; iniciando com índice vazio.', err);
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer != null) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.doPersist();
    }, PERSIST_DEBOUNCE_MS);
  }

  /** Persistência atômica: escreve em .tmp e renomeia para o path final. */
  private doPersist(): void {
    try {
      const dir = dirname(this.filePath);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const list = Array.from(this.tasks.values());
      const tmpPath = `${this.filePath}.tmp`;
      writeFileSync(tmpPath, JSON.stringify(list, null, 0), 'utf-8');
      renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('FileTaskIndexRepository: falha ao persistir tarefas:', err);
      throw err;
    }
  }

  add(task: IndexedTask): void {
    this.tasks.set(task.id, { ...task });
    this.schedulePersist();
  }

  get(id: string): IndexedTask | undefined {
    const t = this.tasks.get(id);
    return t ? { ...t } : undefined;
  }

  listByStatus(status: IndexedTask['status']): IndexedTask[] {
    return Array.from(this.tasks.values())
      .filter((t) => t.status === status)
      .map((t) => ({ ...t }));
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
    this.schedulePersist();
  }

  cancel(id: string): boolean {
    const t = this.tasks.get(id);
    if (!t) return false;
    t.status = 'cancelled';
    this.schedulePersist();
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
