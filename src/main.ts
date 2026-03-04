import { Telegraf } from 'telegraf';
import { config } from './config/env.js';
import { QwenAssistantAdapter } from './infrastructure/qwen/QwenAssistantAdapter.js';
import { TelegramClientAdapter } from './infrastructure/telegram/TelegramClientAdapter.js';
import { InMemoryInboxRepository } from './infrastructure/inbox/InMemoryInboxRepository.js';
import { FileConversationSessionRepository } from './infrastructure/session/FileConversationSessionRepository.js';
import { StickerService } from './infrastructure/stickers/StickerService.js';
import { FileTaskIndexRepository } from './infrastructure/tasks/FileTaskIndexRepository.js';
import { CronRunnerService } from './infrastructure/tasks/CronRunnerService.js';
import { createMcpServersFactory } from './app/createMcpServersForChat.js';
import { HandleUserMessage } from './application/use-cases/HandleUserMessage.js';
import { TelegramBotController } from './interfaces/telegram/TelegramBotController.js';

async function main(): Promise<void> {
  const assistant = new QwenAssistantAdapter({
    cwd: config.qwen.cwd,
    model: config.qwen.model,
    maxSessionTurns: config.qwen.maxSessionTurns,
  });

  const available = await assistant.isAvailable();
  if (!available) {
    console.warn(
      'Aviso: Qwen Code pode não estar instalado ou configurado. A partir do SDK 0.1.1 o CLI vem embutido.'
    );
  }

  const inbox = new InMemoryInboxRepository();
  const session = new FileConversationSessionRepository(config.conversation.sessionsDir);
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

  const getMcpServers = createMcpServersFactory({
    inbox,
    messaging,
    stickerService,
    taskIndex,
    cronRunner,
  });

  const handleUserMessage = new HandleUserMessage(
    assistant,
    messaging,
    inbox,
    session,
    getMcpServers,
    config.telegram.allowedChatIds,
    config.conversation.windowSize,
    config.qwen.queryTimeoutMs
  );

  const controller = new TelegramBotController(handleUserMessage);
  messaging.onMessage((msg) => controller.handle(msg));

  await messaging.start();
  console.log('Bot Telegram (CloseCrab) em execução. Mensagens vão para o inbox da IA; ela lê via MCP e responde.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
