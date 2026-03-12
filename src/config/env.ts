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
    CONVERSATION_COMPRESSION_ENABLED: z.string().optional(),
    CONVERSATION_COMPRESSION_KEEP_LAST_FULL: z.string().optional(),
    CONVERSATION_COMPRESSION_MAX_TURNS: z.string().optional(),
    FACTUAL_MEMORY_DIR: z.string().optional(),
    FACTUAL_MEMORY_MAX_IN_PROMPT: z.string().optional(),
    STICKERS_DIR: z.string().default('./data/stickers/anime-pack'),
    STICKERS_USAGE_PATH: z.string().default('./data/stickers/usage.json'),
    QWEN_CWD: z.string().optional(),
    QWEN_MODEL: z.string().optional(),
    QWEN_QUERY_TIMEOUT_MS: z.string().optional(),
    DASHSCOPE_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    TASKS_FILE_PATH: z.string().default('./data/tasks.json'),
    USERS_DIR: z.string().default('./data/users'),
    AUDIT_DIR: z.string().default('./data/audit'),
    WHATSAPP_ENABLED: z.string().optional(),
    // RAG (memória factual com embedding)
    EMBEDDING_ENABLED: z.string().optional(),
    EMBEDDING_PROVIDER: z.string().optional(),
    EMBEDDING_API_KEY: z.string().optional(),
    EMBEDDING_MODEL: z.string().optional(),
    EMBEDDING_OLLAMA_BASE_URL: z.string().optional(),
    EMBEDDING_DIMENSIONS: z.string().optional(),
    EMBEDDING_TOP_K: z.string().optional(),
    TRANSLATION_ENABLED: z.string().optional(),
    TRANSLATION_PROVIDER: z.string().optional(),
    GOOGLE_TRANSLATE_API_KEY: z.string().optional(),
    // Email
    EMAIL_ENABLED: z.string().optional(),
    EMAIL_SMTP_HOST: z.string().optional(),
    EMAIL_SMTP_PORT: z.string().optional(),
    EMAIL_SMTP_USER: z.string().optional(),
    EMAIL_SMTP_PASS: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    EMAIL_IMAP_HOST: z.string().optional(),
    EMAIL_IMAP_PORT: z.string().optional(),
    EMAIL_IMAP_TLS: z.string().optional(),
    // OAuth2 (Obrigatório para Outlook/Hotmail em 2026)
    EMAIL_OAUTH_CLIENT_ID: z.string().optional(),
    EMAIL_OAUTH_CLIENT_SECRET: z.string().optional(),
    EMAIL_OAUTH_REFRESH_TOKEN: z.string().optional(),
    EMAIL_TO_DEFAULT: z.string().optional(),
    LOG_LEVEL: z.string().optional(),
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
    const compressionEnabled = /^(1|true|yes)$/i.test(raw.CONVERSATION_COMPRESSION_ENABLED ?? '');
    const keepLastFull = Math.max(
      2,
      Math.min(20, parseInt(raw.CONVERSATION_COMPRESSION_KEEP_LAST_FULL ?? '6', 10) || 6)
    );
    const maxTurnsToLoad = Math.max(
      keepLastFull + 2,
      Math.min(200, parseInt(raw.CONVERSATION_COMPRESSION_MAX_TURNS ?? '30', 10) || 30)
    );
    return {
      telegram: {
        getBotToken: () => raw.TELEGRAM_BOT_TOKEN,
        allowedChatIds,
      },
      whatsapp: {
        enabled: /^(1|true|yes)$/i.test(raw.WHATSAPP_ENABLED ?? 'true'), // Padrão true para não quebrar o comportamento atual
      },
      conversation: {
        sessionsDir: raw.CONVERSATION_SESSIONS_DIR,
        windowSize,
        compressionEnabled,
        compressionKeepLastFull: keepLastFull,
        compressionMaxTurnsToLoad: maxTurnsToLoad,
      },
      factualMemory: {
        dir: raw.FACTUAL_MEMORY_DIR ?? './data/factual-memory',
        maxInPrompt: Math.max(10, Math.min(500, parseInt(raw.FACTUAL_MEMORY_MAX_IN_PROMPT ?? '50', 10) || 50)),
      },
      rag: {
        embeddingEnabled: /^(1|true|yes)$/i.test(raw.EMBEDDING_ENABLED ?? ''),
        embeddingProvider: raw.EMBEDDING_PROVIDER?.trim() ?? 'openai',
        embeddingApiKey: raw.EMBEDDING_API_KEY?.trim() || undefined,
        embeddingModel: raw.EMBEDDING_MODEL?.trim() ?? 'text-embedding-3-small',
        embeddingOllamaBaseUrl: raw.EMBEDDING_OLLAMA_BASE_URL?.trim() ?? 'http://localhost:11434',
        embeddingDimensions: Math.max(1, parseInt(raw.EMBEDDING_DIMENSIONS ?? '1536', 10) || 1536),
        embeddingTopK: Math.max(1, Math.min(100, parseInt(raw.EMBEDDING_TOP_K ?? '10', 10) || 10)),
        translationEnabled: /^(1|true|yes)$/i.test(raw.TRANSLATION_ENABLED ?? ''),
        translationProvider: raw.TRANSLATION_PROVIDER?.trim() ?? 'qwen',
        googleTranslateApiKey: raw.GOOGLE_TRANSLATE_API_KEY?.trim() || undefined,
      },
      stickers: {
        dir: raw.STICKERS_DIR,
        usagePath: raw.STICKERS_USAGE_PATH,
      },
      qwen: {
        cwd: raw.QWEN_CWD ?? process.cwd(),
        model: raw.QWEN_MODEL ?? undefined,
        maxSessionTurns: 50,
        queryTimeoutMs,
        getDashscopeApiKey: () => raw.DASHSCOPE_API_KEY?.trim() || undefined,
        getOpenaiApiKey: () => raw.OPENAI_API_KEY?.trim() || undefined,
        pathEnv: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      },
      log: {
        level: (raw.LOG_LEVEL ?? 'info').trim() || 'info',
      },
      tasks: {
        filePath: raw.TASKS_FILE_PATH,
      },
      users: {
        dir: raw.USERS_DIR,
      },
      audit: {
        dir: raw.AUDIT_DIR ?? './data/audit',
      },
      email: {
        enabled: /^(1|true|yes)$/i.test(raw.EMAIL_ENABLED ?? 'false'),
        smtpHost: raw.EMAIL_SMTP_HOST,
        smtpPort: parseInt(raw.EMAIL_SMTP_PORT ?? '587', 10),
        smtpUser: raw.EMAIL_SMTP_USER,
        smtpPass: raw.EMAIL_SMTP_PASS,
        from: raw.EMAIL_FROM,
        toDefault: raw.EMAIL_TO_DEFAULT?.trim() || undefined,
        imapHost: raw.EMAIL_IMAP_HOST || raw.EMAIL_SMTP_HOST?.replace('smtp', 'imap'),
        imapPort: parseInt(raw.EMAIL_IMAP_PORT ?? '993', 10),
        imapTls: /^(1|true|yes)$/i.test(raw.EMAIL_IMAP_TLS ?? 'true'),
        oauth2: (raw.EMAIL_OAUTH_CLIENT_ID && raw.EMAIL_OAUTH_CLIENT_SECRET && raw.EMAIL_OAUTH_REFRESH_TOKEN) ? {
          clientId: raw.EMAIL_OAUTH_CLIENT_ID,
          clientSecret: raw.EMAIL_OAUTH_CLIENT_SECRET,
          refreshToken: raw.EMAIL_OAUTH_REFRESH_TOKEN,
        } : undefined,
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
