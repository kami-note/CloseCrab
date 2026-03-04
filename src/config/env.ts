import 'dotenv/config';

/** Configuração da aplicação a partir de variáveis de ambiente. */

function env(key: string, defaultValue?: string): string | undefined {
  return process.env[key] ?? defaultValue;
}

function envList(key: string, separator = ','): string[] | null {
  const raw = process.env[key];
  if (!raw?.trim()) return null;
  return raw
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Telegram */
export const telegram = {
  /** Token do bot (obrigatório). Obter com @BotFather. */
  getBotToken(): string {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      throw new Error('Defina TELEGRAM_BOT_TOKEN no ambiente ou em .env');
    }
    return token;
  },
  /** Chat IDs permitidos (vírgula). null = qualquer um pode usar. */
  allowedChatIds: envList('TELEGRAM_ALLOWED_CHAT_IDS'),
} as const;

/** Histórico de conversa por chat */
export const conversation = {
  /** Diretório onde as sessões são salvas (uma pasta por chat). */
  sessionsDir: env('CONVERSATION_SESSIONS_DIR', './data/sessoes')!,
  /** Número de trocas (user + assistant) no contexto. */
  windowSize: 10,
} as const;

/** Figurinhas (pacotes com manifest.json + .webp) */
export const stickers = {
  /** Pasta com subpastas por pacote (cada uma com manifest.json e .webp). */
  dir: env('STICKERS_DIR', './data/stickers/anime-pack')!,
  /** Caminho do JSON que persiste contagem de uso (mais usadas primeiro). */
  usagePath: env('STICKERS_USAGE_PATH', './data/stickers/usage.json')!,
} as const;

/** Qwen / assistente */
export const qwen = {
  /** Diretório de trabalho do Qwen. */
  cwd: env('QWEN_CWD', process.cwd())!,
  /** Nome do modelo. */
  model: process.env.QWEN_MODEL,
  /** Máximo de trocas por sessão no SDK. */
  maxSessionTurns: 20,
} as const;
