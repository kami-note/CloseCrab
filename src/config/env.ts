import 'dotenv/config';
import { z } from 'zod';

/**
 * Única entrada para variáveis de ambiente: schema Zod valida e transforma
 * process.env em um objeto de configuração tipado. Nada mais no app deve ler
 * process.env diretamente.
 */
const envSchema = z
  .object({
    TELEGRAM_BOT_TOKEN: z.string().min(1, 'Defina TELEGRAM_BOT_TOKEN no ambiente ou em .env'),
    TELEGRAM_ALLOWED_CHAT_IDS: z.string().optional(),
    CONVERSATION_SESSIONS_DIR: z.string().default('./data/sessoes'),
    CONVERSATION_WINDOW_SIZE: z.string().default('10'),
    STICKERS_DIR: z.string().default('./data/stickers/anime-pack'),
    STICKERS_USAGE_PATH: z.string().default('./data/stickers/usage.json'),
    QWEN_CWD: z.string().optional(),
    QWEN_MODEL: z.string().optional(),
    QWEN_QUERY_TIMEOUT_MS: z.string().optional(),
    TASKS_FILE_PATH: z.string().default('./data/tasks.json'),
  })
  .transform((raw) => {
    const allowedChatIds = raw.TELEGRAM_ALLOWED_CHAT_IDS?.trim()
      ? raw.TELEGRAM_ALLOWED_CHAT_IDS.split(',').map((s) => s.trim()).filter(Boolean)
      : null;
    const parsed = parseInt(raw.CONVERSATION_WINDOW_SIZE, 10);
    const windowSize = Number.isNaN(parsed) || parsed < 1 ? 10 : Math.min(parsed, 500);
    const queryTimeoutMs = Math.max(
      0,
      parseInt(raw.QWEN_QUERY_TIMEOUT_MS ?? '300000', 10) || 0
    );
    return {
      telegram: {
        getBotToken: () => raw.TELEGRAM_BOT_TOKEN,
        allowedChatIds,
      },
      conversation: {
        sessionsDir: raw.CONVERSATION_SESSIONS_DIR,
        windowSize,
      },
      stickers: {
        dir: raw.STICKERS_DIR,
        usagePath: raw.STICKERS_USAGE_PATH,
      },
      qwen: {
        cwd: raw.QWEN_CWD ?? process.cwd(),
        model: raw.QWEN_MODEL ?? undefined,
        maxSessionTurns: 20,
        queryTimeoutMs,
      },
      tasks: {
        filePath: raw.TASKS_FILE_PATH,
      },
    };
  });

type Config = z.infer<typeof envSchema>;

let cached: Config | null = null;

function loadConfig(): Config {
  if (cached) return cached;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const msg = result.error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');
    throw new Error(`Configuração inválida: ${msg}`);
  }
  cached = result.data;
  return cached;
}

/**
 * Única entrada de configuração da aplicação.
 * Todas as variáveis de ambiente são lidas e validadas aqui (via Zod).
 * O resto do app deve importar apenas `config` deste módulo.
 */
export const config = loadConfig();
