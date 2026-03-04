/**
 * Entidade de mensagem trocada entre usuário e assistente.
 */
export interface Message {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp?: Date;
}
