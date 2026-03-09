import cron from 'node-cron';
import type { IndexedTask, IndexedTaskPayload } from '../../domain/entities/IndexedTask.js';
import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';

export type TaskExecutor = (task: IndexedTask, payload: IndexedTaskPayload) => Promise<void>;

/**
 * Serviço que executa tarefas agendadas (cron e at) usando o índice de tarefas.
 * Quando uma tarefa dispara, chama o executor (ex.: enviar mensagem ao chat).
 */
export class CronRunnerService {
  private readonly timeouts = new Map<string, NodeJS.Timeout>();
  private readonly cronTasks = new Map<string, cron.ScheduledTask>();

  constructor(
    private readonly taskIndex: ITaskIndexRepository,
    private readonly executor: TaskExecutor
  ) {}

  /**
   * Registra uma tarefa "at" (execução única) no runner. Deve ser chamado
   * após adicionar a tarefa no taskIndex.
   */
  scheduleAt(task: IndexedTask): void {
    if (task.kind !== 'at' || task.status !== 'scheduled' || task.runAt == null) return;
    const delay = task.runAt - Date.now();
    if (delay <= 0) {
      this.runTask(task);
      return;
    }
    const timeout = setTimeout(() => {
      this.timeouts.delete(task.id);
      this.runTask(task);
    }, delay);
    this.timeouts.set(task.id, timeout);
  }

  /**
   * Registra uma tarefa cron no runner. Deve ser chamado após adicionar
   * a tarefa no taskIndex.
   */
  scheduleCron(task: IndexedTask): void {
    if (task.kind !== 'cron' || task.status !== 'scheduled' || !task.cronExpression) return;
    const valid = cron.validate(task.cronExpression);
    if (!valid) return;
    const scheduled = cron.schedule(task.cronExpression, () => this.runTask(task));
    this.cronTasks.set(task.id, scheduled);
  }

  /**
   * Cancela a execução de uma tarefa agendada (para "at" e "cron").
   */
  cancelScheduled(taskId: string): void {
    const timeout = this.timeouts.get(taskId);
    if (timeout) {
      clearTimeout(timeout);
      this.timeouts.delete(taskId);
    }
    const cronTask = this.cronTasks.get(taskId);
    if (cronTask) {
      cronTask.stop();
      this.cronTasks.delete(taskId);
    }
  }

  /**
   * Registra um subagente como "running" no índice (não inicia execução aqui;
   * quem chama é quem disparou o subagente).
   */
  registerRunning(task: IndexedTask): void {
    this.taskIndex.updateStatus(task.id, 'running', { startedAt: Date.now() });
  }

  /**
   * Marca um subagente como concluído.
   */
  markCompleted(taskId: string): void {
    this.taskIndex.updateStatus(taskId, 'completed', { completedAt: Date.now() });
  }

  private async runTask(task: IndexedTask): Promise<void> {
    const current = this.taskIndex.get(task.id);
    if (!current || current.status !== 'scheduled') return;
    this.taskIndex.updateStatus(task.id, 'running', { startedAt: Date.now() });
    if (task.kind === 'at') this.timeouts.delete(task.id);
    let success = false;
    try {
      await this.executor(task, task.payload ?? {});
      success = true;
    } catch (e) {
      console.error('CronRunnerService executor failed:', task.id, e);
      // Não relançar: runTask é chamado por setTimeout/cron sem await; rethrow causaria unhandled rejection e crash.
    } finally {
      const after = this.taskIndex.get(task.id);
      if (after && after.status !== 'cancelled') {
        if (success) {
          if (task.kind === 'cron') {
            this.taskIndex.updateStatus(task.id, 'scheduled');
          } else {
            this.taskIndex.updateStatus(task.id, 'completed', { completedAt: Date.now() });
          }
        } else {
          // Falha: cron volta a scheduled (retry no próximo tick); at fica cancelled (one-shot falhou).
          if (task.kind === 'cron') {
            this.taskIndex.updateStatus(task.id, 'scheduled');
          } else {
            this.taskIndex.updateStatus(task.id, 'cancelled');
          }
        }
      }
    }
  }

  /**
   * Reinicia todos os agendamentos a partir do índice (útil após restart).
   * Marca subagentes que estavam "running" como cancelled — após reinício
   * não há processo real, são órfãos.
   */
  reloadFromIndex(): void {
    for (const task of this.taskIndex.listRunning()) {
      if (task.kind === 'subagent') {
        this.taskIndex.cancel(task.id);
        console.warn(`Subagente órfão (reinício): ${task.id} — ${task.description}`);
      }
    }
    for (const task of this.taskIndex.listScheduled()) {
      if (task.kind === 'at') this.scheduleAt(task);
      else if (task.kind === 'cron') this.scheduleCron(task);
    }
  }
}
