import type { IndexedTask } from '../entities/IndexedTask.js';

/**
 * Porta do repositório de tarefas indexadas: crons, agendamentos "at" e
 * subagentes em execução. A IA usa o MCP de cronjob para agendar e consultar.
 */
export interface ITaskIndexRepository {
  add(task: IndexedTask): void;
  get(id: string): IndexedTask | undefined;
  listByStatus(status: IndexedTask['status']): IndexedTask[];
  listByChat(chatId: string): IndexedTask[];
  listAll(): IndexedTask[];
  updateStatus(id: string, status: IndexedTask['status'], extra?: { startedAt?: number; completedAt?: number }): void;
  cancel(id: string): boolean;
  /** Lista tarefas agendadas (cron ou at) que ainda não rodaram. */
  listScheduled(): IndexedTask[];
  /** Lista subagentes (ou qualquer tarefa) com status running. */
  listRunning(): IndexedTask[];
}
