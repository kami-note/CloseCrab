import type { IncomingMessage } from '../../domain/ports/IMessagingClient.js';
import type { IUserRepository } from '../../domain/ports/IUserRepository.js';
import { UserMessages } from '../userMessages.js';

/**
 * Resultado da validação: ok ou mensagem de erro para enviar ao usuário.
 */
export type ValidationResult = { valid: true } | { valid: false; errorMessage: string };

/**
 * Valida mensagens recebidas (chat permitido e texto não vazio).
 */
export interface IMessageValidator {
  validate(message: IncomingMessage): Promise<ValidationResult>;
}

/**
 * Implementação que verifica tanto a lista fixa no .env quanto o repositório de usuários.
 */
export class MessageValidator implements IMessageValidator {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly allowedChatIds: string[] | null = null
  ) {}

  async validate(message: IncomingMessage): Promise<ValidationResult> {
    // Lista de permitidos e /register só fazem sentido no Telegram; WhatsApp não usa essa validação.
    const isWhatsApp = message.source === 'whatsapp';
    if (!isWhatsApp) {
      const isAlwaysAllowed = this.allowedChatIds !== null && this.allowedChatIds.includes(message.chatId);
      if (!isAlwaysAllowed) {
        const user = await this.userRepository.findById(message.chatId);
        if (!user || !user.isAuthorized) {
          return {
            valid: false,
            errorMessage: UserMessages.validationPrivateUse,
          };
        }
      }
    }

    // 3. Verificar conteúdo
    if (!message.text?.trim()) {
      return { valid: false, errorMessage: UserMessages.validationEmptyText };
    }

    return { valid: true };
  }
}
