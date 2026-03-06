import type { HandleUserMessage } from '../../application/use-cases/HandleUserMessage.js';
import type { IMessagingClient, IncomingMessage } from '../../domain/ports/IMessagingClient.js';
import type { TelegramCommandRegistry } from './TelegramCommandRegistry.js';

/**
 * Controller que conecta mensagens do Telegram ao caso de uso HandleUserMessage ou aos comandos.
 */
export class TelegramBotController {
  constructor(
    private readonly handleUserMessage: HandleUserMessage,
    private readonly messaging: IMessagingClient,
    private readonly commandRegistry: TelegramCommandRegistry
  ) {}

  async handle(message: IncomingMessage): Promise<void> {
    // 1. Tentar processar como comando
    const handled = await this.commandRegistry.dispatch({
      message,
      reply: (text) => this.messaging.sendText(message.chatId, text),
    });

    if (handled) return;

    // 2. Se não for comando, vai para o fluxo normal de IA
    return this.handleUserMessage.execute(message);
  }

  getCommands(): { command: string; description: string }[] {
    return this.commandRegistry.getAll().map(cmd => ({
      command: cmd.command,
      description: cmd.description,
    }));
  }
}
