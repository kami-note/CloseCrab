import type { TelegramCommand, TelegramCommandContext } from '../TelegramCommand.js';

export class MeUidCommand implements TelegramCommand {
  readonly command = 'meuid';
  readonly description = 'Informa o seu Chat ID';

  async execute(ctx: TelegramCommandContext): Promise<void> {
    await ctx.reply(
      `Seu Chat ID: <code>${ctx.message.chatId}</code>\n\nAdicione este valor em TELEGRAM_ALLOWED_CHAT_IDS no .env para restringir o bot só a você.`,
    );
  }
}
