/**
 * Porta para envio de mensagens ao usuário (ex.: Telegram).
 * Desacopla a lógica de negócio do canal de comunicação.
 */
export interface IMessagingClient {
  /**
   * Envia uma mensagem de texto para um chat.
   */
  sendText(chatId: string, text: string): Promise<void>;

  /**
   * Envia uma mensagem indicando que o bot está digitando.
   */
  sendTyping(chatId: string): Promise<void>;

  /**
   * Envia uma figurinha ao chat. pathOrFileId: caminho absoluto do .webp ou file_id do Telegram.
   */
  sendSticker?(chatId: string, pathOrFileId: string): Promise<void>;

  /**
   * Envia uma imagem ao chat (ex: PNG, JPG).
   */
  sendImage?(chatId: string, pathOrFileId: string, caption?: string): Promise<void>;

  /**
   * Envia um documento genérico (PDF, ZIP, etc).
   */
  sendDocument?(chatId: string, pathOrFileId: string, caption?: string): Promise<void>;

  /**
   * Inicia o cliente (ex.: polling ou webhook).
   */
  start(): Promise<void>;

  /**
   * Encerra o cliente.
   */
  stop(): Promise<void>;

  /**
   * Define os comandos do bot no Telegram.
   */
  setCommands?(commands: { command: string; description: string }[]): Promise<void>;

  /**
   * Registra handler para mensagens recebidas.
   */
  onMessage(handler: MessageHandler): void;
}

export interface IncomingMessage {
  /** Identificador único da mensagem (ex.: message_id do Telegram ou _serialized do WhatsApp). */
  id?: string;
  chatId: string;
  text: string;
  userId?: string;
  username?: string;
  /** Canal de origem. Usado para aplicar regras por plataforma (ex.: lista de permitidos só no Telegram). */
  source?: 'telegram' | 'whatsapp';
}

export type MessageHandler = (message: IncomingMessage) => Promise<void>;
