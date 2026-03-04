import { Telegraf } from 'telegraf';
import type { IMessagingClient, IncomingMessage, MessageHandler } from '../../domain/ports/IMessagingClient.js';

/**
 * Adaptador do Telegraf para a porta IMessagingClient.
 */
export class TelegramClientAdapter implements IMessagingClient {
  private handler: MessageHandler | null = null;

  constructor(private readonly bot: Telegraf) {}

  onMessage(fn: MessageHandler): void {
    this.handler = fn;
  }

  async sendText(chatId: string, text: string): Promise<void> {
    await this.bot.telegram.sendMessage(chatId, text, { parse_mode: 'HTML' });
  }

  async sendTyping(chatId: string): Promise<void> {
    await this.bot.telegram.sendChatAction(chatId, 'typing');
  }

  async start(): Promise<void> {
    this.bot.on('text', async (ctx) => {
      const msg: IncomingMessage = {
        chatId: String(ctx.chat.id),
        text: ctx.message.text ?? '',
        userId: ctx.from?.id.toString(),
        username: ctx.from?.username,
      };
      if (this.handler) {
        await this.handler(msg);
      }
    });

    this.bot.start((ctx) =>
      ctx.reply(
        'Olá! Sou um bot conectado ao Qwen. Envie qualquer pergunta ou tarefa em texto que eu processarei com o assistente.'
      )
    );

    await this.bot.launch();
  }

  async stop(): Promise<void> {
    this.bot.stop('Encerrando bot.');
  }
}
