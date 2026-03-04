import 'dotenv/config';
import { Telegraf } from 'telegraf';
import { QwenAssistantAdapter } from './infrastructure/qwen/QwenAssistantAdapter.js';
import { TelegramClientAdapter } from './infrastructure/telegram/TelegramClientAdapter.js';
import { InMemoryInboxRepository } from './infrastructure/inbox/InMemoryInboxRepository.js';
import { FileConversationSessionRepository } from './infrastructure/session/FileConversationSessionRepository.js';
import { createInboxMcpServer } from './infrastructure/mcp/InboxMcpServer.js';
import { HandleUserMessage } from './application/use-cases/HandleUserMessage.js';
import { TelegramBotController } from './interfaces/telegram/TelegramBotController.js';

const QWEN_CWD = process.env.QWEN_CWD ?? process.cwd();
const QWEN_MODEL = process.env.QWEN_MODEL;

/** Lista de chat IDs permitidos (vírgula). Se vazio, qualquer um pode usar. */
const ALLOWED_CHAT_IDS =
  process.env.TELEGRAM_ALLOWED_CHAT_IDS?.split(',')
    .map((s) => s.trim())
    .filter(Boolean) ?? null;

function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error('Defina TELEGRAM_BOT_TOKEN no ambiente ou em .env');
    process.exit(1);
  }
  return token;
}
const BOT_TOKEN = getBotToken();

async function main(): Promise<void> {
  const assistant = new QwenAssistantAdapter({
    cwd: QWEN_CWD,
    model: QWEN_MODEL,
    maxSessionTurns: 20,
  });

  const available = await assistant.isAvailable();
  if (!available) {
    console.warn(
      'Aviso: Qwen Code pode não estar instalado ou configurado. A partir do SDK 0.1.1 o CLI vem embutido.'
    );
  }

  const inbox = new InMemoryInboxRepository();
  /** Histórico de conversa persiste em arquivo para manter contexto após reinício. */
  const sessionsDir = process.env.CONVERSATION_SESSIONS_DIR ?? './data/sessions';
  const session = new FileConversationSessionRepository(sessionsDir);

  const bot = new Telegraf(BOT_TOKEN);
  const messaging = new TelegramClientAdapter(bot);

  // Nova instância do servidor MCP a cada query: o SDK só permite uma conexão por instância.
  const getMcpServers = (chatId: string) => {
    const sentViaMcpRef = { current: false };
    return {
      mcpServers: {
        inbox: createInboxMcpServer({
          inbox,
          sendToChat: (text) => messaging.sendText(chatId, text),
          sentViaMcpRef,
        }),
      },
      sentViaMcpRef,
    };
  };

  const handleUserMessage = new HandleUserMessage(
    assistant,
    messaging,
    inbox,
    session,
    getMcpServers,
    ALLOWED_CHAT_IDS,
    10 // janela: últimas 10 trocas por chat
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
