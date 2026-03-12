import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';
import type { StickerEntry } from '../../domain/entities/StickerEntry.js';
import type { IAssistantService } from '../../domain/ports/IAssistantService.js';
import type { IContextCompressor } from '../../domain/ports/IContextCompressor.js';
import type { IConversationSessionRepository } from '../../domain/ports/IConversationSessionRepository.js';
import type { IFactualMemoryRepository } from '../../domain/ports/IFactualMemoryRepository.js';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { IMcpServersFactory } from '../../domain/ports/IMcpServersFactory.js';
import type { IMessagingClient, IncomingMessage } from '../../domain/ports/IMessagingClient.js';
import type { IConversationPromptBuilder } from '../services/ConversationPromptBuilder.js';
import type { FactualMemoryRagPipeline } from '../services/FactualMemoryRagPipeline.js';
import type { IMessageValidator } from '../services/MessageValidator.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';
import { formatError, UserMessages } from '../userMessages.js';

const MAX_AUDIT_ERROR_MESSAGE = 500;
function sanitizeForAudit(err: unknown): string {
  const s = err instanceof Error ? err.message : String(err);
  return s.slice(0, MAX_AUDIT_ERROR_MESSAGE);
}

/**
 * Caso de uso: mensagem vai para o inbox da IA; a IA lê e responde no chat via MCP.
 * Mantém histórico por chat com sliding window (últimas N trocas) para contexto.
 *
 * SOLID:
 * - SRP: validação e construção de prompt delegados a MessageValidator e ConversationPromptBuilder.
 * - OCP: novos validadores ou builders podem ser injetados sem alterar esta classe.
 * - DIP: depende de portas (interfaces), não de implementações concretas.
 */
/** Opções de compactação de contexto (quando IContextCompressor é injetado). */
export interface ContextCompressionConfig {
  /** Quantos turnos manter completos (nunca compactar nem eliminar). */
  keepLastFull: number;
  /** Quantos turnos carregar do histórico para então compactar os mais antigos. */
  maxTurnsToLoad: number;
}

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
    private readonly queryTimeoutMs: number = 0,
    /** Repositório de memória factual (opcional). Se presente, fatos do chat são injetados no prompt. */
    private readonly factualMemory?: IFactualMemoryRepository,
    /** Máximo de fatos a injetar no prompt (evita estourar contexto com milhares). Últimos N por createdAt. */
    private readonly factualMemoryMaxInPrompt: number = 50,
    /** Pipeline RAG (opcional). Se presente e retornar fatos, usa busca por similaridade; senão fallback para últimos N. */
    private readonly ragPipeline?: FactualMemoryRagPipeline,
    /** Compressor de contexto (opcional). Se presente, turnos antigos são compactados; últimos keepLastFull ficam completos. */
    private readonly contextCompressor?: IContextCompressor,
    /** Config da compactação (usado só quando contextCompressor está presente). */
    private readonly compressionConfig?: ContextCompressionConfig,
    /** Audit logger (opcional). Se presente, erros e eventos são registrados. */
    private readonly audit?: IAuditLogger
  ) {}

  async execute(message: IncomingMessage, messagingOverride?: IMessagingClient): Promise<void> {
    const messaging = messagingOverride || this.messaging;
    console.log(`[HandleUserMessage] Iniciando processamento para chat ${message.chatId}: "${message.text?.slice(0, 50)}..." (ID: ${message.id || 'N/A'})`);
    const validation = await this.validator.validate(message);
    if (!validation.valid) {
      this.audit?.log({
        action: 'validation.rejected',
        resource: 'message',
        resourceId: message.chatId,
        actor: message.chatId,
        details: { reason: (validation as { errorMessage?: string }).errorMessage?.slice(0, 200) ?? 'invalid' },
      });
      if (validation.errorMessage) {
        await messaging.sendText(message.chatId, validation.errorMessage);
      }
      return;
    }

    const { chatId, text, userId, username, id: messageId } = message;
    const userContent = text!.trim();

    // 1. Verificar se esta mensagem já foi processada recentemente (Deduplicação)
    const recentHistory = await this.session.getRecent(chatId, 5);
    const alreadyPresent = recentHistory.find(t => 
      (messageId && t.messageId === messageId) || 
      (t.role === 'user' && t.content === userContent && Math.abs(Date.now() - t.sentAt) < 60000)
    );

    if (alreadyPresent) {
      this.audit?.log({
        action: 'message.ignored_duplicate',
        resource: 'message',
        resourceId: chatId,
        actor: chatId,
        details: { messageId, contentPreview: userContent.slice(0, 80) },
      });
      console.log(`[HandleUserMessage] Mensagem ignorada (já presente no histórico): ${messageId || userContent.slice(0, 20)}`);
      // Se a última mensagem for do usuário e for esta, talvez devêssemos continuar se não houver resposta da IA
      const lastTurn = recentHistory[recentHistory.length - 1];
      if (lastTurn && lastTurn.role === 'user' && (lastTurn.messageId === messageId || lastTurn.content === userContent)) {
        console.log(`[HandleUserMessage] Continuando processamento de mensagem pendente sem resposta.`);
        this.inbox.push(chatId, { text: userContent, userId, username });
      } else {
        return;
      }
    } else {
      this.inbox.push(chatId, { text: userContent, userId, username });
      const userSentAt = Date.now();
      await this.appendUserTurn(chatId, userContent, userSentAt, messageId);
    }

    await messaging.sendTyping(chatId);

    // Processamento do Qwen em background: execute() retorna logo; resposta é enviada quando pronta
    void this.processWithAssistant(chatId, messaging, messagingOverride).catch(async (err) => {
      console.error(`[HandleUserMessage] Erro capturado no processamento assíncrono (chat ${chatId}):`, err);
      const isTimeout = err instanceof Error && err.message === 'QUERY_TIMEOUT';
      this.audit?.log({
        action: 'error.assistant',
        resource: 'message',
        resourceId: chatId,
        actor: chatId,
        details: { isTimeout, message: sanitizeForAudit(err) },
      });
      const msg = isTimeout ? UserMessages.errorTimeout : err instanceof Error ? err.message : UserMessages.errorAssistantGeneric;
      const errorText = formatError(msg);
      await this.appendAssistantTurn(chatId, errorText, undefined, Date.now()).catch(e => console.warn('[HandleUserMessage] Erro ao salvar turno de erro:', e));
      await messaging.sendText(chatId, errorText).catch(e => console.error('[HandleUserMessage] Erro fatal ao tentar avisar o usuário do erro:', e));
    });
  }

  /**
   * Roda em background: carrega contexto, chama o assistente (Qwen) e envia a resposta ao chat.
   * Erros são reportados via catch no chamador (void this.processWithAssistant(...).catch(...)).
   */
  private async processWithAssistant(
    chatId: string,
    messaging: IMessagingClient,
    messagingOverride?: IMessagingClient
  ): Promise<void> {
    // Marcar leitura das mensagens anteriores da IA
    await this.session.markLastAssistantReadAt(chatId, Date.now()).catch(e => console.warn(`[HandleUserMessage] Aviso: falha ao marcar leitura (chat ${chatId}):`, e));

    let recentTurns: ConversationTurn[];
    let summaryBlock: string | undefined;

    // Lógica de compressão SEMPRE carrega um limite para evitar prompts infinitos
    const maxTurns = this.compressionConfig?.maxTurnsToLoad || this.conversationWindowSize * 2;

    if (this.contextCompressor && this.compressionConfig) {
      const { keepLastFull } = this.compressionConfig;
      const turns = await this.session.getRecent(chatId, maxTurns);
      const prepared = this.contextCompressor.prepareContext(turns, {
        keepLastFull,
        maxCharsPerOldTurn: 150,
      });
      recentTurns = prepared.recentTurns;
      summaryBlock = prepared.summaryBlock || undefined;
    } else {
      recentTurns = await this.session.getRecent(chatId, this.conversationWindowSize);
    }

    const lastUserContent = recentTurns.filter(t => t.role === 'user').pop()?.content ?? '';
    let factsForPrompt: Awaited<ReturnType<IFactualMemoryRepository['getForChat']>> = [];
    let factualMemoryHint: string | undefined;
    if (this.factualMemory) {
      if (this.ragPipeline) {
        const ragFacts = await this.ragPipeline.getFactsForPrompt(chatId, lastUserContent);
        if (ragFacts != null && ragFacts.length > 0) {
          factsForPrompt = ragFacts;
          factualMemoryHint = 'Fatos recuperados por relevância para sua pergunta.';
        } else {
          const all = await this.factualMemory.getForChat(chatId);
          factsForPrompt = all.slice(-this.factualMemoryMaxInPrompt);
          if (all.length > this.factualMemoryMaxInPrompt) {
            factualMemoryHint = `Há ${all.length} fatos no total; aqui estão os ${this.factualMemoryMaxInPrompt} mais recentes.`;
          }
        }
      } else {
        const all = await this.factualMemory.getForChat(chatId);
        factsForPrompt = all.slice(-this.factualMemoryMaxInPrompt);
        if (all.length > this.factualMemoryMaxInPrompt) {
          factualMemoryHint = `Há ${all.length} fatos no total; aqui estão os ${this.factualMemoryMaxInPrompt} mais recentes.`;
        }
      }
    }

    const prompt = this.promptBuilder.build(chatId, recentTurns, {
      factualMemory: factsForPrompt.length > 0 ? factsForPrompt : undefined,
      factualMemoryHint,
      summaryBlock,
    });

    const { mcpServers, sentViaMcpRef, sentStickerRef } = this.mcpServersFactory.getForChat(chatId, messagingOverride);

    let fullReply = '';
    let errorFromChunk: string | null = null;
    const runQuery = async () => {
      const result = await this.assistant.query(prompt, { mcpServers, chatId });
      for await (const chunk of result.chunks) {
        if (chunk.type === 'assistant') {
          fullReply += chunk.content;
          if (fullReply.length >= 3500 && !sentViaMcpRef.current) {
            await messaging.sendText(chatId, fullReply);
            fullReply = '';
          }
        } else if (chunk.type === 'error') {
          errorFromChunk = chunk.error;
          this.audit?.log({
            action: 'error.assistant_chunk',
            resource: 'message',
            resourceId: chatId,
            actor: chatId,
            details: { error: String(chunk.error).slice(0, MAX_AUDIT_ERROR_MESSAGE) },
          });
          console.error(`[HandleUserMessage] Erro do assistente (chat ${chatId}):`, errorFromChunk);
          await messaging.sendText(chatId, formatError(chunk.error)).catch(e => console.error('[HandleUserMessage] Falha ao enviar erro ao chat:', e));
          return;
        }
      }
      if (fullReply && !sentViaMcpRef.current) {
        await messaging.sendText(chatId, fullReply).catch(e => console.error('[HandleUserMessage] Falha ao enviar fullReply ao chat:', e));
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
    const assistantContent = errorFromChunk != null ? formatError(errorFromChunk) : fullReply;
    if (!sentViaMcpRef.current && assistantContent) {
      await this.appendAssistantTurn(chatId, assistantContent, sentStickerRef, assistantSentAt);
    }
  }

  private async appendUserTurn(chatId: string, content: string, sentAt: number, messageId?: string): Promise<void> {
    await this.session.append(chatId, { role: 'user', content, sentAt, messageId });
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
