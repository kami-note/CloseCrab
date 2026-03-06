import type { IncomingMessage } from '../../domain/ports/IMessagingClient.js';
import type { IUserRepository } from '../../domain/ports/IUserRepository.js';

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
    // 1. Verificar se está na lista fixa do .env
    const isAlwaysAllowed = this.allowedChatIds !== null && this.allowedChatIds.includes(message.chatId);
    
    if (!isAlwaysAllowed) {
      // 2. Verificar no repositório de usuários
      const user = await this.userRepository.findById(message.chatId);
      if (!user || !user.isAuthorized) {
        return { 
          valid: false, 
          errorMessage: 'Este bot é de uso privado. Se você deseja solicitar acesso, use o comando /register.' 
        };
      }
    }

    // 3. Verificar conteúdo
    if (!message.text?.trim()) {
      return { valid: false, errorMessage: 'Envie uma mensagem de texto para eu processar.' };
    }

    return { valid: true };
  }
}
