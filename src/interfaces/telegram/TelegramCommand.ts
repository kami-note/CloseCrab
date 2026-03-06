import type { IncomingMessage } from '../../domain/ports/IMessagingClient.js';

export interface TelegramCommandContext {
  message: IncomingMessage;
  reply: (text: string) => Promise<void>;
}

/**
 * Interface para comandos do Telegram.
 */
export interface TelegramCommand {
  readonly command: string;
  readonly description: string;
  execute(ctx: TelegramCommandContext): Promise<void>;
}
