/**
 * Mensagem armazenada no inbox da IA (por chat).
 */
export interface InboxMessage {
  readonly text: string;
  readonly userId?: string;
  readonly username?: string;
  readonly timestamp: number;
}
