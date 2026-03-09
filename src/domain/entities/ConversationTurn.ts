/**
 * Um turno da conversa (usuário ou assistente) para histórico de sessão.
 * sentAt: quando a mensagem foi enviada/registrada.
 * readAt: quando a outra parte "leu" (ex.: mensagem do assistente lida pelo usuário
 * quando ele envia a próxima mensagem; a API do Telegram não envia evento de leitura para bots).
 */
export interface ConversationTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  /** Timestamp (ms) em que o turno foi registrado. */
  readonly sentAt: number;
  /** Timestamp (ms) em que a outra parte leu, se conhecido (ex.: usuário respondeu após a mensagem do assistente). */
  readonly readAt?: number;
  /** ID único da mensagem na plataforma de origem (se houver). */
  readonly messageId?: string;
}
