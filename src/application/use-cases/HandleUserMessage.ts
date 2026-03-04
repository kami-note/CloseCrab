import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';
import type { StickerEntry } from '../../domain/entities/StickerEntry.js';
import type { IAssistantService } from '../../domain/ports/IAssistantService.js';
import type { IConversationSessionRepository } from '../../domain/ports/IConversationSessionRepository.js';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { IMessagingClient, IncomingMessage } from '../../domain/ports/IMessagingClient.js';

const INBOX_PROMPT = (chatId: string) =>
  `Responda sempre em português. Você tem mensagens novas no inbox. Use a ferramenta read_inbox com chat_id igual a "${chatId}" para ler o que o usuário enviou. Depois responda ao usuário e use a ferramenta send_message com o texto da sua resposta para enviar sua mensagem no Telegram. Se quiser enviar uma figurinha, use list_stickers (paginado; as mais usadas vêm primeiro) e depois send_sticker com o id escolhido. As figurinhas que você enviar ficam registradas no histórico (id, nome e sentimento), para você manter contexto nas próximas mensagens.
Você também tem o MCP cronjob: pode agendar lembretes com schedule_cron (expressão cron, ex. "0 9 * * *" para todo dia às 9h) ou schedule_at (uma vez em data/hora ou em X minutos); use list_scheduled e list_running para ver o que está agendado ou rodando; cancel_task para cancelar; register_subagent para indexar um subagente rodando em paralelo e mark_subagent_completed quando terminar. Chat ID desta conversa: ${chatId}.`;

function formatMeta(t: ConversationTurn): string {
  const parts: string[] = [];
  parts.push(`enviada em ${new Date(t.sentAt).toLocaleString('pt-BR')}`);
  if (t.readAt != null) {
    parts.push(`lida em ${new Date(t.readAt).toLocaleString('pt-BR')}`);
  }
  return parts.length > 0 ? ` (${parts.join('; ')})` : '';
}

function formatHistory(turns: ConversationTurn[]): string {
  if (turns.length === 0) return '';
  const lines = turns.map((t) => {
    const who = t.role === 'user' ? 'Usuário' : 'Assistente';
    const meta = formatMeta(t);
    return `${who}: ${t.content}${meta}`;
  });
  return `Histórico recente da conversa (use como contexto; datas indicam quando foi enviada e quando foi lida):\n${lines.join('\n')}\n\n---\n\n`;
}

export interface McpServersResult {
  mcpServers: Record<string, unknown>;
  sentViaMcpRef: { current: boolean };
  /** Figurinha enviada nesta resposta (para gravar no histórico e manter contexto). */
  sentStickerRef?: { current: StickerEntry | null };
}

/**
 * Caso de uso: mensagem vai para o inbox da IA; a IA lê e responde no chat via MCP.
 * Mantém histórico por chat com sliding window (últimas N trocas) para contexto.
 * Se allowedChatIds for informado, só esses chats podem usar o bot.
 */
export class HandleUserMessage {
  constructor(
    private readonly assistant: IAssistantService,
    private readonly messaging: IMessagingClient,
    private readonly inbox: IInboxRepository,
    private readonly session: IConversationSessionRepository,
    private readonly getMcpServers: (chatId: string) => McpServersResult,
    private readonly allowedChatIds: string[] | null = null,
    /** Número de trocas (user+assistant) a incluir no contexto. Default 10. */
    private readonly conversationWindowSize: number = 10,
    /** Timeout da consulta em ms. 0 = sem timeout. */
    private readonly queryTimeoutMs: number = 0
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

    const userContent = text.trim();
    const userSentAt = Date.now();

    try {
      await this.session.markLastAssistantReadAt(chatId, userSentAt);

      const recent = await this.session.getRecent(chatId, this.conversationWindowSize);
      const historyBlock = formatHistory(recent);
      const prompt = historyBlock
        ? `${historyBlock}${INBOX_PROMPT(chatId)}`
        : INBOX_PROMPT(chatId);

      const { mcpServers, sentViaMcpRef, sentStickerRef } = this.getMcpServers(chatId);

      let fullReply = '';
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
      await this.session.append(chatId, {
        role: 'user',
        content: userContent,
        sentAt: userSentAt,
      });

      let assistantContent = fullReply;
      if (sentStickerRef?.current) {
        const s = sentStickerRef.current;
        const stickerNote = `[Figurinha enviada: ${s.id} — "${s.name}" (${s.sentiment})]`;
        assistantContent = fullReply ? `${fullReply}\n${stickerNote}` : stickerNote;
      }
      await this.session.append(chatId, {
        role: 'assistant',
        content: assistantContent,
        sentAt: assistantSentAt,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.message === 'QUERY_TIMEOUT';
      if (isTimeout) {
        await this.session.append(chatId, {
          role: 'user',
          content: userContent,
          sentAt: userSentAt,
        });
      }
      const msg = isTimeout
        ? 'A consulta demorou muito e foi cancelada. Tente de novo.'
        : err instanceof Error
          ? err.message
          : 'Erro ao consultar o assistente.';
      await this.messaging.sendText(chatId, `Erro: ${msg}`);
    }
  }
}
