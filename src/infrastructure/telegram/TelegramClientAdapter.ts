import { Telegraf, Input } from 'telegraf';
import type { IMessagingClient, IncomingMessage, MessageHandler } from '../../domain/ports/IMessagingClient.js';

/** Escapa caracteres especiais para uso seguro em HTML (parse_mode: 'HTML' do Telegram). */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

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
    const safeText = escapeHtml(text);
    await this.bot.telegram.sendMessage(chatId, safeText, { parse_mode: 'HTML' });
  }

  async sendTyping(chatId: string): Promise<void> {
    await this.bot.telegram.sendChatAction(chatId, 'typing');
  }

  /** Envia uma figurinha ao chat. pathOrFileId: caminho absoluto do .webp ou file_id do Telegram. */
  async sendSticker(chatId: string, pathOrFileId: string): Promise<void> {
    const isPath = pathOrFileId.includes('/') || pathOrFileId.includes('\\') || pathOrFileId.endsWith('.webp');
    const sticker = isPath ? Input.fromLocalFile(pathOrFileId, 'sticker.webp') : pathOrFileId;
    await this.bot.telegram.sendSticker(chatId, sticker);
  }

  async sendImage(chatId: string, pathOrFileId: string, caption?: string): Promise<void> {
    const isPath = pathOrFileId.includes('/') || pathOrFileId.includes('\\') || pathOrFileId.endsWith('.png') || pathOrFileId.endsWith('.jpg');
    const photo = isPath ? Input.fromLocalFile(pathOrFileId) : pathOrFileId;
    await this.bot.telegram.sendPhoto(chatId, photo, { caption });
  }

  async setCommands(commands: { command: string; description: string }[]): Promise<void> {
    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
      try {
        await this.bot.telegram.setMyCommands(commands);
        return;
      } catch (err: unknown) {
        attempt++;
        const isTimeout = err && typeof err === 'object' && 'code' in (err as any) && (err as any).code === 'ETIMEDOUT';
        
        if (attempt >= maxRetries || !isTimeout) {
          throw err;
        }

        const waitTime = Math.pow(2, attempt) * 2000; // 4s, 8s...
        await new Promise((resolve) => setTimeout(resolve, waitTime));
      }
    }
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

    await this.bot.launch();
  }

  async stop(): Promise<void> {
    this.bot.stop('Encerrando bot.');
  }
}
