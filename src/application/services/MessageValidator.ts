import type { IncomingMessage } from '../../domain/ports/IMessagingClient.js';

/**
 * Resultado da validação: ok ou mensagem de erro para enviar ao usuário.
 * Single Responsibility: validar permissão de chat e conteúdo da mensagem.
 */
export type ValidationResult = { valid: true } | { valid: false; errorMessage: string };

/**
 * Valida mensagens recebidas (chat permitido e texto não vazio).
 * Permite estender regras sem alterar o caso de uso (Open/Closed).
 */
export interface IMessageValidator {
  validate(message: IncomingMessage): ValidationResult;
}

/**
 * Implementação padrão: lista de chat IDs permitidos (null = todos) e exige texto.
 */
export class MessageValidator implements IMessageValidator {
  constructor(private readonly allowedChatIds: string[] | null = null) {}

  validate(message: IncomingMessage): ValidationResult {
    if (this.allowedChatIds !== null && !this.allowedChatIds.includes(message.chatId)) {
      return { valid: false, errorMessage: 'Este bot é de uso privado.' };
    }
    if (!message.text?.trim()) {
      return { valid: false, errorMessage: 'Envie uma mensagem de texto para eu processar.' };
    }
    return { valid: true };
  }
}
