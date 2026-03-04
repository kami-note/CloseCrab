/**
 * Representa uma tarefa indexada pelo sistema: cron, agendamento único (at)
 * ou subagente/subprocesso em execução.
 */
export type IndexedTaskKind = 'cron' | 'at' | 'subagent';

export type IndexedTaskStatus = 'scheduled' | 'running' | 'completed' | 'cancelled';

export interface IndexedTaskPayload {
  /** Ação a executar quando o agendamento disparar (ex.: enviar mensagem ao chat). */
  action?: string;
  /** Chat ao qual a tarefa está associada (opcional). */
  chatId?: string;
  /** Texto ou prompt a usar na execução. */
  text?: string;
  /** Dados extras para a ação. */
  [key: string]: unknown;
}

export interface IndexedTask {
  id: string;
  kind: IndexedTaskKind;
  status: IndexedTaskStatus;
  /** Descrição legível (ex.: "Lembrete diário 9h"). */
  description: string;
  /** Expressão cron (apenas para kind === 'cron'). Ex.: "0 9 * * *" = todo dia às 9h. */
  cronExpression?: string;
  /** Timestamp de execução única (apenas para kind === 'at'). */
  runAt?: number;
  payload?: IndexedTaskPayload;
  /** Quando foi criada/agendada. */
  createdAt: number;
  /** Quando começou a rodar (subagent) ou quando foi executada (at). */
  startedAt?: number;
  /** Quando terminou (subagent completed / at executado). */
  completedAt?: number;
  /** ID do chat que solicitou (para contexto). */
  chatId?: string;
}
