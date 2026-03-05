import { Telegraf } from 'telegraf';
import { config } from '../config/env.js';
import { HandleUserMessage } from '../application/use-cases/HandleUserMessage.js';
import { MessageValidator } from '../application/services/MessageValidator.js';
import { ConversationPromptBuilder } from '../application/services/ConversationPromptBuilder.js';
import { TelegramBotController } from '../interfaces/telegram/TelegramBotController.js';
import { QwenAssistantAdapter } from '../infrastructure/qwen/QwenAssistantAdapter.js';
import { TelegramClientAdapter } from '../infrastructure/telegram/TelegramClientAdapter.js';
import { InMemoryInboxRepository } from '../infrastructure/inbox/InMemoryInboxRepository.js';
import { FileConversationSessionRepository } from '../infrastructure/session/FileConversationSessionRepository.js';
import { SimpleContextCompressor } from '../infrastructure/session/SimpleContextCompressor.js';
import { FileFactualMemoryRepository } from '../infrastructure/memory/FileFactualMemoryRepository.js';
import { StickerService } from '../infrastructure/stickers/StickerService.js';
import { FileTaskIndexRepository } from '../infrastructure/tasks/FileTaskIndexRepository.js';
import { CronRunnerService } from '../infrastructure/tasks/CronRunnerService.js';
import { SubagentRunner } from '../infrastructure/subagents/SubagentRunner.js';
import { getSubagentRegistry } from '../infrastructure/subagents/subagentRegistry.js';
import { createMcpServersFactory } from './createMcpServersForChat.js';
import type { IMessagingClient } from '../domain/ports/IMessagingClient.js';
import type { ContextCompressionConfig } from '../application/use-cases/HandleUserMessage.js';

/**
 * Resultado do Composition Root: aplicação montada e pronta para iniciar.
 * Pattern: Factory + Composition Root — única responsabilidade de montar as dependências.
 */
export interface App {
  /** Cliente de mensagens (Telegram); registrar handlers e chamar start(). */
  messaging: IMessagingClient;
  /** Controller que processa mensagens recebidas. */
  controller: TelegramBotController;
}

/**
 * Monta a aplicação (Composition Root): resolve todas as dependências
 * e retorna o controller e o cliente de mensagens.
 * O ponto de entrada (main) só chama createApp(), registra o handler e inicia.
 */
export function createApp(): App {
  const assistant = new QwenAssistantAdapter({
    cwd: config.qwen.cwd,
    model: config.qwen.model,
    maxSessionTurns: config.qwen.maxSessionTurns,
  });

  const inbox = new InMemoryInboxRepository();
  const session = new FileConversationSessionRepository(config.conversation.sessionsDir);
  const factualMemory = new FileFactualMemoryRepository(config.factualMemory.dir);
  const stickerService = new StickerService(config.stickers.dir, config.stickers.usagePath);
  const taskIndex = new FileTaskIndexRepository(config.tasks.filePath);

  const bot = new Telegraf(config.telegram.getBotToken());
  const messaging = new TelegramClientAdapter(bot);

  const cronRunner = new CronRunnerService(taskIndex, async (task, payload) => {
    const chatId = payload?.chatId as string | undefined;
    const text = (payload?.text as string) ?? task.description;
    if (chatId && text) await messaging.sendText(chatId, text);
  });
  cronRunner.reloadFromIndex();

  const subagentRegistry = getSubagentRegistry();
  const subagentRunner = new SubagentRunner(assistant, subagentRegistry, config.qwen.queryTimeoutMs || 0);

  const mcpServersFactory = createMcpServersFactory({
    inbox,
    messaging,
    stickerService,
    taskIndex,
    cronRunner,
    subagentRunner,
    factualMemory,
  });

  const validator = new MessageValidator(config.telegram.allowedChatIds);
  const promptBuilder = new ConversationPromptBuilder(subagentRegistry);

  const contextCompressor = config.conversation.compressionEnabled
    ? new SimpleContextCompressor()
    : undefined;
  const compressionConfig: ContextCompressionConfig | undefined = config.conversation.compressionEnabled
    ? {
        keepLastFull: config.conversation.compressionKeepLastFull,
        maxTurnsToLoad: config.conversation.compressionMaxTurnsToLoad,
      }
    : undefined;

  const handleUserMessage = new HandleUserMessage(
    assistant,
    messaging,
    inbox,
    session,
    mcpServersFactory,
    validator,
    promptBuilder,
    config.conversation.windowSize,
    config.qwen.queryTimeoutMs,
    factualMemory,
    config.factualMemory.maxInPrompt,
    contextCompressor,
    compressionConfig
  );

  const controller = new TelegramBotController(handleUserMessage);

  // Verificação opcional ao montar o app (aviso se Qwen não estiver disponível)
  assistant.isAvailable().then((available) => {
    if (!available) {
      console.warn(
        'Aviso: Qwen Code pode não estar instalado ou configurado. A partir do SDK 0.1.1 o CLI vem embutido.'
      );
    }
  }).catch((e) => console.warn('isAvailable:', e));

  return { messaging, controller };
}
