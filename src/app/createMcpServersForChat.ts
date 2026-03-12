import type { StickerEntry } from '../domain/entities/StickerEntry.js';
import type { IInboxRepository } from '../domain/ports/IInboxRepository.js';
import type { IFactualMemoryRepository } from '../domain/ports/IFactualMemoryRepository.js';
import type { IMessagingClient } from '../domain/ports/IMessagingClient.js';
import type { IMcpServersFactory, McpServersResult } from '../domain/ports/IMcpServersFactory.js';
import type { ITaskIndexRepository } from '../domain/ports/ITaskIndexRepository.js';
import type { ISubagentRunner } from '../domain/ports/ISubagentRunner.js';
import type { IConversationSessionRepository } from '../domain/ports/IConversationSessionRepository.js';
import type { IEmailService } from '../domain/ports/IEmailService.js';
import type { IAuditLogger } from '../domain/ports/IAuditLogger.js';
import { createInboxMcpServer } from '../infrastructure/mcp/InboxMcpServer.js';
import { createCronjobMcpServer } from '../infrastructure/mcp/CronjobMcpServer.js';
import type { CronRunnerService } from '../infrastructure/tasks/CronRunnerService.js';
import type { StickerService } from '../infrastructure/stickers/StickerService.js';
import type { WhatsAppClientAdapter } from '../infrastructure/whatsapp/WhatsAppClientAdapter.js';
import { createWhatsAppMcpServer } from '../infrastructure/mcp/WhatsAppMcpServer.js';
import { createConfigMcpServer } from '../infrastructure/mcp/ConfigMcpServer.js';
import { createEmailMcpServer } from '../infrastructure/mcp/EmailMcpServer.js';
import { createLatexMcpServer, isLatexAvailable } from '../infrastructure/mcp/LatexMcpServer.js';

export interface McpServersFactoryDeps {
  inbox: IInboxRepository;
  session: IConversationSessionRepository;
  messaging: IMessagingClient;
  stickerService: StickerService;
  taskIndex: ITaskIndexRepository;
  cronRunner: CronRunnerService;
  /** Caminho do arquivo .env para configuração via MCP. */
  envFilePath?: string;
  /** Adaptador de WhatsApp para ferramentas de MCP. Opcional. */
  whatsappClient?: WhatsAppClientAdapter;
  /** Runner de subagentes (opcional). Se presente, spawn_subagent fica disponível para a IA. */
  subagentRunner?: ISubagentRunner;
  /** Repositório de memória factual (opcional). Se presente, save_fact e list_facts ficam disponíveis. */
  factualMemory?: IFactualMemoryRepository;
  /** Quando definido, save_fact usa tradução + embedding antes de salvar (RAG). */
  enrichFactForSave?: (fact: string, category?: string) => Promise<{
    fact: string;
    category?: string;
    embedding?: number[];
  }>;
  /** Serviço de e-mail (opcional). Se presente, send_email fica disponível. */
  emailService?: IEmailService;
  /** Audit logger (opcional). Se presente, config MCP audita env updates e restart. */
  audit?: IAuditLogger;
}

/**
 * Cria a implementação da porta IMcpServersFactory para cada chatId
 * (read_inbox, send_message, list_stickers, send_sticker, cronjob).
 * Reutilizável para testes ou outros pontos de entrada.
 */
export function createMcpServersFactory(deps: McpServersFactoryDeps): IMcpServersFactory {
  const {
    inbox,
    session,
    messaging,
    stickerService,
    taskIndex,
    cronRunner,
    envFilePath,
    whatsappClient,
    subagentRunner,
    factualMemory,
    enrichFactForSave,
    emailService,
    audit,
  } = deps;

  const getForChat = (chatId: string, messagingOverride?: IMessagingClient): McpServersResult => {
    const targetMessaging = messagingOverride || messaging;
    const sentViaMcpRef = { current: false };
    const sentStickerRef: { current: StickerEntry | null } = { current: null };

    const sendToChat = async (text: string) => {
      await targetMessaging.sendText(chatId, text);
      await session.append(chatId, {
        role: 'assistant',
        content: text,
        sentAt: Date.now(),
      });
    };

    const sendStickerToChat =
      typeof targetMessaging.sendSticker === 'function'
        ? async (stickerId: string) => {
            const path = await stickerService.getStickerPath(stickerId);
            if (!path) throw new Error('Figurinha não encontrada.');
            await targetMessaging.sendSticker!(chatId, path);
            const entry = await stickerService.getStickerEntry(stickerId);
            const s = entry ?? { id: stickerId, name: stickerId, sentiment: '' };
            const stickerNote = `[Figurinha enviada: ${s.id} — "${s.name}" (${s.sentiment})]`;
            await session.append(chatId, {
              role: 'assistant',
              content: stickerNote,
              sentAt: Date.now(),
            });
          }
        : undefined;

    const sendFileToChat =
      typeof targetMessaging.sendDocument === 'function'
        ? async (filePath: string, caption?: string) => {
            await targetMessaging.sendDocument!(chatId, filePath, caption);
            // Opcional: registrar envio de arquivo no histórico?
            const note = `[Arquivo enviado: ${filePath}${caption ? ` — "${caption}"` : ''}]`;
            await session.append(chatId, {
              role: 'assistant',
              content: note,
              sentAt: Date.now(),
            });
          }
        : undefined;

    const mcpServers: Record<string, any> = {
      inbox: createInboxMcpServer({
        inbox,
        sendToChat,
        sentViaMcpRef,
        sentStickerRef,
        stickerService,
        sendStickerToChat,
        sendFileToChat,
        factualMemory: factualMemory ? { repo: factualMemory, chatId, enrichFactForSave } : undefined,
      }),
      cronjob: createCronjobMcpServer({
        taskIndex,
        cronRunner,
        chatId,
        subagentRunner,
        sendToChat,
      }),
      ...(isLatexAvailable() ? { latex: createLatexMcpServer() } : {}),
    };

    if (envFilePath) {
      mcpServers.config = createConfigMcpServer({ envFilePath, audit });
    }

    if (whatsappClient) {
      mcpServers.whatsapp = createWhatsAppMcpServer({
        whatsappClient,
        inbox,
      });
    }

    if (emailService) {
      mcpServers.email = createEmailMcpServer({
        emailService,
      });
    }

    return {
      mcpServers,
      sentViaMcpRef,
      sentStickerRef,
    };
  };

  return { getForChat };
}

