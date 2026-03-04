import type { IAssistantService } from '../../domain/ports/IAssistantService.js';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { IMessagingClient, IncomingMessage } from '../../domain/ports/IMessagingClient.js';

const INBOX_PROMPT = (chatId: string) =>
  `Você tem mensagens novas no inbox. Use a ferramenta read_inbox com chat_id igual a "${chatId}" para ler o que o usuário enviou. Depois responda ao usuário e use a ferramenta send_message com o texto da sua resposta para enviar sua mensagem no Telegram. Chat ID desta conversa: ${chatId}.`;

export interface McpServersResult {
  mcpServers: Record<string, unknown>;
  sentViaMcpRef: { current: boolean };
}

/**
 * Caso de uso: mensagem vai para o inbox da IA; a IA lê e responde no chat via MCP.
 * Se allowedChatIds for informado, só esses chats podem usar o bot.
 */
export class HandleUserMessage {
  constructor(
    private readonly assistant: IAssistantService,
    private readonly messaging: IMessagingClient,
    private readonly inbox: IInboxRepository,
    private readonly getMcpServers: (chatId: string) => McpServersResult,
    private readonly allowedChatIds: string[] | null = null
  ) {}

  async execute(message: IncomingMessage): Promise<void> {
    const { chatId, text, userId, username } = message;

    if (this.allowedChatIds !== null && !this.allowedChatIds.includes(chatId)) {
      await this.messaging.sendText(chatId, 'Este bot é de uso privado.');
      return;
    }

    if (!text?.trim()) {
      await this.messaging.sendText(chatId, 'Envie uma mensagem de texto para eu processar.');
      return;
    }

    this.inbox.push(chatId, { text: text.trim(), userId, username });
    await this.messaging.sendTyping(chatId);

    try {
      const { mcpServers, sentViaMcpRef } = this.getMcpServers(chatId);
      const result = await this.assistant.query(INBOX_PROMPT(chatId), {
        mcpServers,
      });

      let fullReply = '';
      for await (const chunk of result.chunks) {
        if (chunk.type === 'assistant') {
          fullReply += chunk.content;
          if (fullReply.length >= 3500 && !sentViaMcpRef.current) {
            await this.messaging.sendText(chatId, fullReply);
            fullReply = '';
          }
        } else if (chunk.type === 'error') {
          await this.messaging.sendText(chatId, `Erro: ${chunk.error}`);
          return;
        }
      }
      if (fullReply && !sentViaMcpRef.current) {
        await this.messaging.sendText(chatId, fullReply);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar o assistente.';
      await this.messaging.sendText(chatId, `Erro: ${msg}`);
    }
  }
}
