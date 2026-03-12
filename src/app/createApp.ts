import { existsSync } from 'fs';
import { Telegraf } from 'telegraf';
import { config } from '../config/env.js';
import { HandleUserMessage } from '../application/use-cases/HandleUserMessage.js';
import { MessageValidator } from '../application/services/MessageValidator.js';
import { ConversationPromptBuilder } from '../application/services/ConversationPromptBuilder.js';
import { TelegramBotController } from '../interfaces/telegram/TelegramBotController.js';
import { TelegramCommandRegistry } from '../interfaces/telegram/TelegramCommandRegistry.js';
import { StartCommand } from '../interfaces/telegram/commands/StartCommand.js';
import { MeUidCommand } from '../interfaces/telegram/commands/MeUidCommand.js';
import { HelpCommand } from '../interfaces/telegram/commands/HelpCommand.js';
import { RegisterCommand } from '../interfaces/telegram/commands/RegisterCommand.js';
import { ApproveCommand } from '../interfaces/telegram/commands/ApproveCommand.js';
import { WhatsAppQrCommand } from '../interfaces/telegram/commands/WhatsAppQrCommand.js';
import { QwenTranslationAdapter } from '../infrastructure/qwen/QwenTranslationAdapter.js';
import { TelegramClientAdapter } from '../infrastructure/telegram/TelegramClientAdapter.js';
import { InMemoryInboxRepository } from '../infrastructure/inbox/InMemoryInboxRepository.js';
import { FileConversationSessionRepository } from '../infrastructure/session/FileConversationSessionRepository.js';
import { SimpleContextCompressor } from '../infrastructure/session/SimpleContextCompressor.js';
import { FileFactualMemoryRepository } from '../infrastructure/memory/FileFactualMemoryRepository.js';
import { FileUserRepository } from '../infrastructure/user/FileUserRepository.js';
import { FileAuditLogger } from '../infrastructure/audit/FileAuditLogger.js';
import { AuditingUserRepository } from '../infrastructure/audit/AuditingUserRepository.js';
import { AuditingConversationSessionRepository } from '../infrastructure/audit/AuditingConversationSessionRepository.js';
import { AuditingFactualMemoryRepository } from '../infrastructure/audit/AuditingFactualMemoryRepository.js';
import { AuditingTaskIndexRepository } from '../infrastructure/audit/AuditingTaskIndexRepository.js';
import { AuditingInboxRepository } from '../infrastructure/audit/AuditingInboxRepository.js';
import { OpenAiEmbeddingAdapter } from '../infrastructure/embedding/OpenAiEmbeddingAdapter.js';
import { OllamaEmbeddingAdapter } from '../infrastructure/embedding/OllamaEmbeddingAdapter.js';
import { GoogleTranslateAdapter } from '../infrastructure/translation/GoogleTranslateAdapter.js';
import { FactualMemoryRagPipeline } from '../application/services/FactualMemoryRagPipeline.js';
import { StickerService } from '../infrastructure/stickers/StickerService.js';
import { FileTaskIndexRepository } from '../infrastructure/tasks/FileTaskIndexRepository.js';
import { CronRunnerService } from '../infrastructure/tasks/CronRunnerService.js';
import { SubagentRunner } from '../infrastructure/subagents/SubagentRunner.js';
import { getSubagentRegistry } from '../infrastructure/subagents/subagentRegistry.js';
import { createMcpServersFactory } from './createMcpServersForChat.js';
import { WhatsAppClientAdapter } from '../infrastructure/whatsapp/WhatsAppClientAdapter.js';
import { EmailServiceAdapter } from '../infrastructure/email/EmailServiceAdapter.js';
import type { IAssistantService } from '../domain/ports/IAssistantService.js';
import type { IFactualMemoryRepository } from '../domain/ports/IFactualMemoryRepository.js';
import type { IEmbeddingService } from '../domain/ports/IEmbeddingService.js';
import type { ITranslationService } from '../domain/ports/ITranslationService.js';
import type { IMessagingClient } from '../domain/ports/IMessagingClient.js';
import type { IUserRepository } from '../domain/ports/IUserRepository.js';
import type { IAuditLogger } from '../domain/ports/IAuditLogger.js';
import type { ContextCompressionConfig } from '../application/use-cases/HandleUserMessage.js';

export interface App {
  messaging: IMessagingClient;
  controller: TelegramBotController;
  whatsapp?: WhatsAppClientAdapter;
  assistant: IAssistantService;
  audit: IAuditLogger;
}

export interface CreateAppDeps {
  assistant: IAssistantService;
  /** When provided, this audit instance is used (e.g. shared with Qwen). Otherwise one is created. */
  audit?: IAuditLogger;
}

/**
 * Composition Root: monta a aplicação com dependências injetadas.
 * O assistente (IA) é fornecido externamente para manter o core desacoplado do Qwen.
 */
export function createApp(deps: CreateAppDeps): App {
  const { assistant, audit: depsAudit } = deps;

  // 1. Infraestrutura e Repositórios (reuse audit from deps if provided)
  const audit = depsAudit ?? new FileAuditLogger(config.audit.dir);
  const { messaging, repos, services } = createInfrastructure(audit);

  // 2. WhatsApp (Opcional, mas habilitado aqui para o MCP)
  const whatsapp = config.whatsapp.enabled
    ? new WhatsAppClientAdapter({
        onQr: async (qrPath) => {
          console.log(`[WhatsApp] Novo QR Code gerado. Use /wa_qr no Telegram para recebê-lo. (Path: ${qrPath})`);
        },
      })
    : undefined;

  // 3. Inteligência e RAG (Opcional)
  const rag = createRagStack(repos.factualMemory, assistant, config);

  // 4. MCP e Subagentes
  const subagentRegistry = getSubagentRegistry();
  const subagentRunner = new SubagentRunner({
    assistant,
    registry: subagentRegistry,
    taskIndex: repos.taskIndex,
    cronRunner: services.cronRunner,
    messaging,
    session: repos.session,
    defaultTimeoutMs: config.qwen.queryTimeoutMs || 0
  });
  
  const mcpServersFactory = createMcpServersFactory({
    ...repos,
    ...services,
    messaging,
    whatsappClient: whatsapp,
    subagentRunner,
    envFilePath: '.env', // Caminho relativo à raiz do projeto
    enrichFactForSave: rag?.pipeline ? (f, c) => rag.pipeline!.enrichFactForSave(f, c) : undefined,
    emailService: services.email,
    audit,
  });

  // 5. Comandos do Telegram
  const commandRegistry = createTelegramCommandRegistry(repos.user, messaging, whatsapp);

  // 6. Lógica de Aplicação (Use Case)
  const handleUserMessage = createHandleUserMessage({
    assistant,
    messaging,
    repos,
    mcpServersFactory,
    subagentRegistry,
    ragPipeline: rag?.pipeline,
    audit,
  });

  const controller = new TelegramBotController(handleUserMessage, messaging, commandRegistry);

  // 7. Handlers Multi-plataforma
  // WhatsApp: Inbox Global + Resposta Direta da IA
  if (whatsapp) {
    whatsapp.onMessage(async (msg) => {
      // 1. Inbox Global (para ferramentas de MCP como read_whatsapp_inbox)
      repos.inbox.push('whatsapp_global', {
        text: msg.text,
        userId: msg.userId || msg.chatId,
        username: msg.username || msg.userId || msg.chatId,
      });

      // 2. Resposta direta da IA
      await handleUserMessage.execute(msg, whatsapp);
    });
  }

  return { messaging, controller, whatsapp, assistant, audit };
}

/** No Docker, localhost não alcança o host; usa host.docker.internal para Ollama no host. */
function resolveOllamaBaseUrl(configured: string): string {
  if (!configured?.trim()) return 'http://localhost:11434';
  const url = configured.trim().replace(/\/$/, '');
  if ((url.includes('localhost') || url.includes('127.0.0.1')) && existsSync('/.dockerenv')) {
    return 'http://host.docker.internal:11434';
  }
  return url;
}

/** Monta o pipeline RAG (embedding + opcional tradução) quando configurado; senão retorna pipeline undefined. */
function createRagStack(
  factualMemory: IFactualMemoryRepository,
  assistant: IAssistantService,
  cfg: typeof config
): { pipeline?: FactualMemoryRagPipeline } {
  if (!cfg.rag.embeddingEnabled) {
    return {};
  }

  let embedding: IEmbeddingService | undefined;

  if (cfg.rag.embeddingProvider === 'ollama') {
    embedding = new OllamaEmbeddingAdapter({
      baseUrl: resolveOllamaBaseUrl(cfg.rag.embeddingOllamaBaseUrl),
      model: cfg.rag.embeddingModel ?? 'nomic-embed-text',
    });
  } else {
    // Default para OpenAI
    if (cfg.rag.embeddingApiKey) {
      embedding = new OpenAiEmbeddingAdapter({
        apiKey: cfg.rag.embeddingApiKey,
        model: cfg.rag.embeddingModel ?? 'text-embedding-3-small',
      });
    }
  }

  if (!embedding) {
    return {};
  }

  let translation: ITranslationService | undefined;

  if (cfg.rag.translationEnabled) {
    if (cfg.rag.translationProvider === 'qwen') {
      translation = new QwenTranslationAdapter(assistant);
    } else if (cfg.rag.googleTranslateApiKey) {
      translation = new GoogleTranslateAdapter({ apiKey: cfg.rag.googleTranslateApiKey });
    }
  }

  const pipeline = new FactualMemoryRagPipeline(factualMemory, translation, embedding, {
    translationEnabled: cfg.rag.translationEnabled,
    embeddingTopK: cfg.rag.embeddingTopK,
  });

  return { pipeline };
}

/** Agrupa a criação de adaptadores e repositórios persistentes (assistant é injetado pelo composition root). */
function createInfrastructure(audit: IAuditLogger) {
  const bot = new Telegraf(config.telegram.getBotToken());
  const messaging = new TelegramClientAdapter(bot, audit);

  const rawInbox = new InMemoryInboxRepository();
  const rawSession = new FileConversationSessionRepository(config.conversation.sessionsDir);
  const rawFactualMemory = new FileFactualMemoryRepository(config.factualMemory.dir);
  const rawTaskIndex = new FileTaskIndexRepository(config.tasks.filePath);
  const rawUser = new FileUserRepository(config.users.dir);

  const repos = {
    inbox: new AuditingInboxRepository(rawInbox, audit),
    session: new AuditingConversationSessionRepository(rawSession, audit),
    factualMemory: new AuditingFactualMemoryRepository(rawFactualMemory, audit),
    taskIndex: new AuditingTaskIndexRepository(rawTaskIndex, audit),
    user: new AuditingUserRepository(rawUser, audit),
  };

  const stickerService = new StickerService(config.stickers.dir, config.stickers.usagePath);
  
  const cronRunner = new CronRunnerService(repos.taskIndex, async (task, payload) => {
    const chatId = payload?.chatId as string | undefined;
    const text = (payload?.text as string) ?? task.description;
    if (chatId && text) {
      await messaging.sendText(chatId, text);
      await repos.session.append(chatId, {
        role: 'assistant',
        content: text,
        sentAt: Date.now(),
      });
    }
  });
  cronRunner.reloadFromIndex();

  const email = config.email.enabled
    ? new EmailServiceAdapter({
        host: config.email.smtpHost,
        port: config.email.smtpPort,
        user: config.email.smtpUser,
        pass: config.email.smtpPass,
        from: config.email.from,
        toDefault: config.email.toDefault,
        imapHost: config.email.imapHost,
        imapPort: config.email.imapPort,
        imapTls: config.email.imapTls,
        oauth2: config.email.oauth2,
      })
    : undefined;

  return { messaging, repos, services: { stickerService, cronRunner, email }, audit };
}

/** Helper para configurar o use case principal. */
function createHandleUserMessage(deps: {
  assistant: IAssistantService;
  messaging: IMessagingClient;
  repos: ReturnType<typeof createInfrastructure>['repos'];
  mcpServersFactory: any;
  subagentRegistry: any;
  ragPipeline?: FactualMemoryRagPipeline;
  audit: IAuditLogger;
}) {
  const validator = new MessageValidator(deps.repos.user, config.telegram.allowedChatIds);
  const promptBuilder = new ConversationPromptBuilder(deps.subagentRegistry);
  const contextCompressor = config.conversation.compressionEnabled ? new SimpleContextCompressor() : undefined;
  
  const compressionConfig: ContextCompressionConfig | undefined = config.conversation.compressionEnabled
    ? {
        keepLastFull: config.conversation.compressionKeepLastFull,
        maxTurnsToLoad: config.conversation.compressionMaxTurnsToLoad,
      }
    : undefined;

  return new HandleUserMessage(
    deps.assistant,
    deps.messaging,
    deps.repos.inbox,
    deps.repos.session,
    deps.mcpServersFactory,
    validator,
    promptBuilder,
    config.conversation.windowSize,
    config.qwen.queryTimeoutMs,
    deps.repos.factualMemory,
    config.factualMemory.maxInPrompt,
    deps.ragPipeline,
    contextCompressor,
    compressionConfig,
    deps.audit
  );
}

/** Configura o registro de comandos do Telegram. */
function createTelegramCommandRegistry(
  userRepo: IUserRepository,
  messaging: IMessagingClient,
  whatsapp: WhatsAppClientAdapter | undefined
): TelegramCommandRegistry {
  const registry = new TelegramCommandRegistry();
  const adminIds = config.telegram.allowedChatIds;

  registry.register(new StartCommand());
  registry.register(new HelpCommand(registry));
  registry.register(new MeUidCommand());
  registry.register(new RegisterCommand(userRepo, messaging, adminIds));
  registry.register(new ApproveCommand(userRepo, messaging, adminIds));
  registry.register(new WhatsAppQrCommand(whatsapp, messaging, adminIds));

  return registry;
}
