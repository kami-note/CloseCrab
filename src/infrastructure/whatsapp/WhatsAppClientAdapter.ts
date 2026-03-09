import pkg from 'whatsapp-web.js';
const { Client, LocalAuth, MessageMedia } = pkg;
import qrcodeTerminal from 'qrcode-terminal';
import QRCode from 'qrcode';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { EventEmitter } from 'events';
import type { IMessagingClient, IncomingMessage, MessageHandler } from '../../domain/ports/IMessagingClient.js';

export interface WhatsAppAdapterOptions {
  onQr?: (qrPath: string) => Promise<void>;
  /** Se verdadeiro, loga no terminal o QR Code (default: true). */
  logQrInTerminal?: boolean;
  /** Pasta para salvar anexos recebidos. */
  attachmentsDir?: string;
}

export type WhatsAppStatus = 'idle' | 'initializing' | 'qr_ready' | 'authenticated' | 'ready' | 'disconnected' | 'auth_failure';

/**
 * Adaptador para o WhatsApp Web usando whatsapp-web.js.
 * Implementa IMessagingClient e fornece métodos extras para MCP.
 */
export class WhatsAppClientAdapter extends EventEmitter implements IMessagingClient {
  private client: pkg.Client;
  private isReady = false;
  private status: WhatsAppStatus = 'idle';
  private lastQr?: string;
  private lastQrTimestamp?: number;
  private handler: MessageHandler | null = null;
  private readonly logQrInTerminal: boolean;
  private readonly attachmentsDir: string;

  constructor(options: WhatsAppAdapterOptions = {}) {
    super();
    const { onQr, logQrInTerminal = true, attachmentsDir } = options;
    this.logQrInTerminal = logQrInTerminal;
    this.attachmentsDir = attachmentsDir || path.join(process.cwd(), 'data', 'attachments');

    if (!fs.existsSync(this.attachmentsDir)) {
      fs.mkdirSync(this.attachmentsDir, { recursive: true });
    }

    this.client = new Client({
      authStrategy: new LocalAuth({
        dataPath: path.join(process.cwd(), '.wwebjs_auth')
      }),
      puppeteer: {
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-extensions',
          '--disable-gpu',
          '--no-zygote',
          '--disable-dev-shm-usage',
        ],
      },
    });

    this.setupEventListeners(onQr);
  }

  private setupEventListeners(_onQrCallback?: (qrPath: string) => Promise<void>) {
    this.client.on('qr', async (qr) => {
      this.lastQr = qr;
      this.lastQrTimestamp = Date.now();
      this.status = 'qr_ready';
      if (this.logQrInTerminal) {
        console.log(`[WhatsApp] QR Code ATUALIZADO (${new Date().toLocaleTimeString()}).`);
        qrcodeTerminal.generate(qr, { small: true });
      }
      this.emit('qr', qr);
    });

    this.client.on('ready', () => {
      console.log('[WhatsApp] Client is ready!');
      this.isReady = true;
      this.status = 'ready';
      this.lastQr = undefined;
      this.emit('ready');
    });

    this.client.on('disconnected', async (reason) => {
      console.warn('[WhatsApp] Client disconnected:', reason);
      this.isReady = false;
      this.status = 'disconnected';
      this.emit('disconnected', reason);
      
      // Attempt to reinitialize after a delay
      setTimeout(() => {
        console.log('[WhatsApp] Tentando reconectar...');
        this.client.initialize().catch(err => {
             console.error('[WhatsApp] Falha na reconexão:', err);
             this.status = 'auth_failure'; // Stop trying if it fails hard
        });
      }, 5000);
    });

    this.client.on('loading_screen', (_percent, _message) => {
      this.status = 'initializing';
    });

    this.client.on('message', async (msg) => {
      if (!this.handler) return;

      let extraInfo = '';
      if (msg.hasMedia) {
        const filePath = await this.saveMedia(msg);
        if (filePath) {
          extraInfo = `\n[ANEXO CAPTURADO AUTOMATICAMENTE: ${filePath}]`;
        }
      }

      const contact = await msg.getContact();
      const incoming: IncomingMessage = {
        id: msg.id._serialized,
        chatId: msg.from,
        text: (msg.body || '') + extraInfo,
        userId: msg.from,
        username: contact.pushname || msg.from,
        source: 'whatsapp',
      };
      await this.handler(incoming);
    });
  }

  private async saveMedia(msg: pkg.Message): Promise<string | null> {
    try {
      const media = await msg.downloadMedia();
      if (!media) return null;
      const filename = media.filename || `file-${Date.now()}.${media.mimetype.split('/')[1] || 'bin'}`;
      const safeFilename = filename.replace(/[^a-z0-9.]/gi, '_').toLowerCase();
      const filePath = path.join(this.attachmentsDir, `${Date.now()}-${safeFilename}`);
      fs.writeFileSync(filePath, media.data, { encoding: 'base64' });
      return filePath;
    } catch (err) {
      console.error('[WhatsApp] Erro ao salvar mídia:', err);
      return null;
    }
  }

  // --- IMessagingClient Implementation ---

  onMessage(handler: MessageHandler): void {
    this.handler = handler;
  }

  async sendText(chatId: string, text: string): Promise<void> {
    this.ensureReady();
    await this.client.sendMessage(this.formatChatId(chatId), text);
  }

  async sendTyping(chatId: string): Promise<void> {
    this.ensureReady();
    const chat = await this.client.getChatById(this.formatChatId(chatId));
    await chat.sendStateTyping();
  }

  async sendImage(chatId: string, pathOrUrl: string, caption?: string): Promise<void> {
    this.ensureReady();
    const media = await this.getMedia(pathOrUrl);
    await this.client.sendMessage(this.formatChatId(chatId), media, { caption });
  }

  async sendSticker(chatId: string, pathOrUrl: string): Promise<void> {
    this.ensureReady();
    const media = await this.getMedia(pathOrUrl);
    await this.client.sendMessage(this.formatChatId(chatId), media, { sendMediaAsSticker: true });
  }

  private async getMedia(pathOrUrl: string): Promise<pkg.MessageMedia> {
    return pathOrUrl.startsWith('http')
      ? await MessageMedia.fromUrl(pathOrUrl)
      : MessageMedia.fromFilePath(pathOrUrl);
  }

  /**
   * Remove arquivos Singleton* do Chromium (SingletonLock, SingletonSocket, SingletonCookie)
   * em diretórios de perfil para evitar erro de Code 21 em ambientes Docker/reinicializações.
   */
  private static clearChromiumSingletonLocks(dir: string, depth = 0): void {
    if (depth > 5) return;
    if (!fs.existsSync(dir)) return;

    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
          this.clearChromiumSingletonLocks(fullPath, depth + 1);
        } else if (entry.isFile() && entry.name.startsWith('Singleton')) {
          try {
            fs.unlinkSync(fullPath);
            // console.log(`[WhatsApp] Lock removido: ${fullPath}`);
          } catch (_e) {
            // Ignora erro se não conseguir remover (permissão, etc)
          }
        }
      }
    } catch (_err) {
      // Ignora erros de leitura do diretório
    }
  }

  private static clearAllChromiumLocks(): void {
    const baseDirs = [
      path.join(process.cwd(), '.wwebjs_auth'),
      path.join(process.cwd(), '.wwebjs_cache'),
      // Removing global home directories to avoid accidental data loss or permission issues
      // path.join(os.homedir(), '.config', 'chromium'),
      // path.join(os.homedir(), '.config', 'google-chrome'),
    ];

    for (const dir of baseDirs) {
      this.clearChromiumSingletonLocks(dir);
    }
  }

  async start(): Promise<void> {
    WhatsAppClientAdapter.clearAllChromiumLocks();
    this.status = 'initializing';
    await this.client.initialize();
  }

  async stop(): Promise<void> {
    await this.client.destroy();
  }

  // --- WhatsApp Specific Methods ---

  getStatus(): WhatsAppStatus {
    return this.status;
  }

  getLastQrTimestamp(): number | undefined {
    return this.lastQrTimestamp;
  }

  async generateQrImage(): Promise<string | null> {
    if (!this.lastQr || this.isReady) return null;
    const qrPath = path.join(os.tmpdir(), `whatsapp-qr-${this.lastQrTimestamp}.png`);
    await QRCode.toFile(qrPath, this.lastQr);
    return qrPath;
  }

  async getChats() {
    await this.ensureReady();
    const chats = await this.client.getChats();
    return chats.map(c => ({
      id: c.id._serialized,
      name: c.name,
      unreadCount: c.unreadCount,
      isGroup: c.isGroup
    }));
  }

  async getChatHistory(chatId: string, limit: number = 10) {
    await this.ensureReady();
    const chat = await this.client.getChatById(this.formatChatId(chatId));
    const messages = await chat.fetchMessages({ limit });
    return messages.map(m => ({
      id: m.id._serialized,
      from: m.from,
      body: m.body,
      hasMedia: m.hasMedia,
      timestamp: m.timestamp * 1000,
      fromMe: m.fromMe
    }));
  }

  /** Baixa a mídia de uma mensagem específica do histórico e retorna o caminho local. */
  async downloadMessageMedia(chatId: string, messageId: string): Promise<string> {
    await this.ensureReady();
    // Busca a mensagem no chat
    const chat = await this.client.getChatById(this.formatChatId(chatId));
    const messages = await chat.fetchMessages({ limit: 50 }); // Busca nas últimas 50
    const msg = messages.find(m => m.id._serialized === messageId);
    
    if (!msg) throw new Error('Mensagem não encontrada nas mensagens recentes do chat.');
    if (!msg.hasMedia) throw new Error('Esta mensagem não possui mídia.');

    const filePath = await this.saveMedia(msg);
    if (!filePath) throw new Error('Falha ao baixar/salvar a mídia do WhatsApp.');
    
    return filePath;
  }

  getReadyStatus(): boolean {
    return this.isReady;
  }

  private async ensureReady(timeoutMs = 10000): Promise<void> {
    if (this.isReady) return;

    // If initializing, wait a bit
    if (this.status === 'initializing' || this.status === 'qr_ready') {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            if (this.isReady) return;
            await new Promise(r => setTimeout(r, 500));
        }
    }
    
    if (!this.isReady) throw new Error(`WhatsApp não está pronto (Status: ${this.status}).`);
  }

  private formatChatId(chatId: string): string {
    return chatId.includes('@') ? chatId : `${chatId}@c.us`;
  }
}
