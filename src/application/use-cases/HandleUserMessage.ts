import type { IAssistantService } from '../../domain/ports/IAssistantService.js';
import type { IMessagingClient, IncomingMessage } from '../../domain/ports/IMessagingClient.js';

/**
 * Caso de uso: processar mensagem do usuário, consultar o assistente (Qwen) e responder no canal.
 */
export class HandleUserMessage {
  constructor(
    private readonly assistant: IAssistantService,
    private readonly messaging: IMessagingClient
  ) {}

  async execute(message: IncomingMessage): Promise<void> {
    const { chatId, text } = message;

    if (!text?.trim()) {
      await this.messaging.sendText(chatId, 'Envie uma mensagem de texto para eu processar.');
      return;
    }

    await this.messaging.sendTyping(chatId);

    try {
      const result = await this.assistant.query(text.trim());

      let fullReply = '';
      for await (const chunk of result.chunks) {
        if (chunk.type === 'assistant') {
          fullReply += chunk.content;
          // Envia em partes para não exceder limite do Telegram (4096 chars)
          if (fullReply.length >= 3500) {
            await this.messaging.sendText(chatId, fullReply);
            fullReply = '';
          }
        } else if (chunk.type === 'error') {
          await this.messaging.sendText(chatId, `Erro: ${chunk.error}`);
          return;
        }
      }
      if (fullReply) {
        await this.messaging.sendText(chatId, fullReply);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar o assistente.';
      await this.messaging.sendText(chatId, `Erro: ${msg}`);
    }
  }
}
