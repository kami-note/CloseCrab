import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';
import type { StickerEntry } from '../../domain/entities/StickerEntry.js';
import type { IAssistantService } from '../../domain/ports/IAssistantService.js';
import type { IConversationSessionRepository } from '../../domain/ports/IConversationSessionRepository.js';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { IMcpServersFactory } from '../../domain/ports/IMcpServersFactory.js';
import type { IMessagingClient, IncomingMessage } from '../../domain/ports/IMessagingClient.js';
import type { IConversationPromptBuilder } from '../services/ConversationPromptBuilder.js';
import type { IMessageValidator } from '../services/MessageValidator.js';

/**
 * Caso de uso: mensagem vai para o inbox da IA; a IA lê e responde no chat via MCP.
 * Mantém histórico por chat com sliding window (últimas N trocas) para contexto.
 *
 * SOLID:
 * - SRP: validação e construção de prompt delegados a MessageValidator e ConversationPromptBuilder.
 * - OCP: novos validadores ou builders podem ser injetados sem alterar esta classe.
 * - DIP: depende de portas (interfaces), não de implementações concretas.
 */
export class HandleUserMessage {
  constructor(
    private readonly assistant: IAssistantService,
    private readonly messaging: IMessagingClient,
    private readonly inbox: IInboxRepository,
    private readonly session: IConversationSessionRepository,
    private readonly mcpServersFactory: IMcpServersFactory,
    private readonly validator: IMessageValidator,
    private readonly promptBuilder: IConversationPromptBuilder,
    /** Número de trocas (user+assistant) a incluir no contexto. Default 10. */
    private readonly conversationWindowSize: number = 10,
    /** Timeout da consulta em ms. 0 = sem timeout. */
    private readonly queryTimeoutMs: number = 0
  ) {}

  async execute(message: IncomingMessage): Promise<void> {
    const validation = this.validator.validate(message);
    if (!validation.valid) {
      await this.messaging.sendText(message.chatId, validation.errorMessage);
      return;
    }

    const { chatId, text, userId, username } = message;
    const userContent = text!.trim();

    this.inbox.push(chatId, { text: userContent, userId, username });
    await this.messaging.sendTyping(chatId);

    const userSentAt = Date.now();

    try {
      await this.session.markLastAssistantReadAt(chatId, userSentAt);

      const recent = await this.session.getRecent(chatId, this.conversationWindowSize);
      const prompt = this.promptBuilder.build(chatId, recent);

      const { mcpServers, sentViaMcpRef, sentStickerRef } = this.mcpServersFactory.getForChat(chatId);

      let fullReply = '';
      /** Quando a stream termina com chunk de erro, guardamos a mensagem para gravar no histórico. */
      let errorFromChunk: string | null = null;
      const runQuery = async () => {
        const result = await this.assistant.query(prompt, { mcpServers });
        for await (const chunk of result.chunks) {
          if (chunk.type === 'assistant') {
            fullReply += chunk.content;
            if (fullReply.length >= 3500 && !sentViaMcpRef.current) {
              await this.messaging.sendText(chatId, fullReply);
              fullReply = '';
            }
          } else if (chunk.type === 'error') {
            errorFromChunk = chunk.error;
            await this.messaging.sendText(chatId, `Erro: ${chunk.error}`);
            return;
          }
        }
        if (fullReply && !sentViaMcpRef.current) {
          await this.messaging.sendText(chatId, fullReply);
        }
      };

      if (this.queryTimeoutMs > 0) {
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('QUERY_TIMEOUT')), this.queryTimeoutMs);
        });
        await Promise.race([runQuery(), timeoutPromise]);
      } else {
        await runQuery();
      }

      const assistantSentAt = Date.now();
      await this.appendUserTurn(chatId, userContent, userSentAt);
      const assistantContent = errorFromChunk != null ? `Erro: ${errorFromChunk}` : fullReply;
      await this.appendAssistantTurn(chatId, assistantContent, sentStickerRef, assistantSentAt);
    } catch (err) {
      const isTimeout = err instanceof Error && err.message === 'QUERY_TIMEOUT';
      await this.appendUserTurn(chatId, userContent, userSentAt);
      const msg = isTimeout
        ? 'A consulta demorou muito e foi cancelada. Tente de novo.'
        : err instanceof Error
          ? err.message
          : 'Erro ao consultar o assistente.';
      const errorText = `Erro: ${msg}`;
      await this.appendAssistantTurn(chatId, errorText, undefined, Date.now());
      await this.messaging.sendText(chatId, errorText);
    }
  }

  private async appendUserTurn(chatId: string, content: string, sentAt: number): Promise<void> {
    await this.session.append(chatId, { role: 'user', content, sentAt });
  }

  private async appendAssistantTurn(
    chatId: string,
    fullReply: string,
    sentStickerRef: { current: StickerEntry | null } | undefined,
    sentAt: number
  ): Promise<void> {
    let assistantContent = fullReply;
    if (sentStickerRef?.current) {
      const s = sentStickerRef.current;
      const stickerNote = `[Figurinha enviada: ${s.id} — "${s.name}" (${s.sentiment})]`;
      assistantContent = fullReply ? `${fullReply}\n${stickerNote}` : stickerNote;
    }
    await this.session.append(chatId, {
      role: 'assistant',
      content: assistantContent,
      sentAt,
    });
  }
}
