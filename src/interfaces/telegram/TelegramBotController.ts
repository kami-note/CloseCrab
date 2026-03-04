import type { HandleUserMessage } from '../../application/use-cases/HandleUserMessage.js';
import type { IncomingMessage } from '../../domain/ports/IMessagingClient.js';

/**
 * Controller que conecta mensagens do Telegram ao caso de uso HandleUserMessage.
 */
export class TelegramBotController {
  constructor(private readonly handleUserMessage: HandleUserMessage) {}

  handle(message: IncomingMessage): Promise<void> {
    return this.handleUserMessage.execute(message);
  }
}
