import 'dotenv/config';
import { Telegraf } from 'telegraf';
import { QwenAssistantAdapter } from './infrastructure/qwen/QwenAssistantAdapter.js';
import { TelegramClientAdapter } from './infrastructure/telegram/TelegramClientAdapter.js';
import { HandleUserMessage } from './application/use-cases/HandleUserMessage.js';
import { TelegramBotController } from './interfaces/telegram/TelegramBotController.js';

const QWEN_CWD = process.env.QWEN_CWD ?? process.cwd();
const QWEN_MODEL = process.env.QWEN_MODEL;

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

  const bot = new Telegraf(BOT_TOKEN);
  const messaging = new TelegramClientAdapter(bot);

  const handleUserMessage = new HandleUserMessage(assistant, messaging);
  const controller = new TelegramBotController(handleUserMessage);

  messaging.onMessage((msg) => controller.handle(msg));

  await messaging.start();
  console.log('Bot Telegram (CloseCrab) em execução. Conectado ao Qwen.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
