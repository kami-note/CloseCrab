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

  constructor(options: WhatsAppAdapterOptions = {}) {
    super();
    const { onQr, logQrInTerminal = true } = options;
    this.logQrInTerminal = logQrInTerminal;

    this.client = new Client({
      authStrategy: new LocalAuth(),
      puppeteer: {
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-extensions'],
      },
    });

    this.setupEventListeners(onQr);
  }

  private setupEventListeners(onQrCallback?: (qrPath: string) => Promise<void>) {
    this.client.on('qr', async (qr) => {
      this.lastQr = qr;
      this.lastQrTimestamp = Date.now();
      this.status = 'qr_ready';
      
      if (this.logQrInTerminal) {
        console.log(`[WhatsApp] QR Code ATUALIZADO (${new Date().toLocaleTimeString()}). Aguardando escaneamento...`);
        qrcodeTerminal.generate(qr, { small: true });
      }

      this.emit('qr', qr);

      if (onQrCallback) {
        try {
          const qrPath = await this.generateQrImage();
          if (qrPath) await onQrCallback(qrPath);
        } catch (err) {
          console.error('[WhatsApp] Erro ao gerar/enviar imagem do QR Code:', err);
        }
      }
    });

    this.client.on('ready', () => {
      console.log('[WhatsApp] Client is ready!');
      this.isReady = true;
      this.status = 'ready';
      this.lastQr = undefined;
      this.lastQrTimestamp = undefined;
      this.emit('ready');
    });

    this.client.on('loading_screen', (percent, message) => {
      console.log(`[WhatsApp] Carregando: ${percent}% - ${message}`);
      this.status = 'initializing';
    });

    this.client.on('authenticated', () => {
      console.log('[WhatsApp] Autenticado com sucesso.');
      this.status = 'authenticated';
    });

    this.client.on('auth_failure', (msg) => {
      console.error('[WhatsApp] FALHA NA AUTENTICAÇÃO:', msg);
      this.status = 'auth_failure';
      this.emit('auth_failure', msg);
    });

    this.client.on('disconnected', (reason) => {
      console.warn('[WhatsApp] Desconectado:', reason);
      this.isReady = false;
      this.status = 'disconnected';
      this.emit('disconnected', reason);
    });
  }

  // --- IMessagingClient Implementation ---

  onMessage(handler: MessageHandler): void {
    this.handler = handler;
  }

  async sendText(chatId: string, text: string): Promise<void> {
    this.ensureReady();
    const target = this.formatChatId(chatId);
    await this.client.sendMessage(target, text);
  }

  async sendTyping(chatId: string): Promise<void> {
    this.ensureReady();
    const target = this.formatChatId(chatId);
    const chat = await this.client.getChatById(target);
    await chat.sendStateTyping();
  }

  async sendImage(chatId: string, pathOrUrl: string, caption?: string): Promise<void> {
    this.ensureReady();
    const target = this.formatChatId(chatId);
    
    let media: pkg.MessageMedia;
    if (pathOrUrl.startsWith('http')) {
      media = await MessageMedia.fromUrl(pathOrUrl);
    } else {
      media = MessageMedia.fromFilePath(pathOrUrl);
    }
    
    await this.client.sendMessage(target, media, { caption });
  }

  async sendSticker(chatId: string, pathOrUrl: string): Promise<void> {
    this.ensureReady();
    const target = this.formatChatId(chatId);
    
    let media: pkg.MessageMedia;
    if (pathOrUrl.startsWith('http')) {
      media = await MessageMedia.fromUrl(pathOrUrl);
    } else {
      media = MessageMedia.fromFilePath(pathOrUrl);
    }
    
    await this.client.sendMessage(target, media, { sendMediaAsSticker: true });
  }

  async start(): Promise<void> {
    console.log('[WhatsApp] Inicializando cliente...');
    this.status = 'initializing';
    await this.client.initialize();
  }

  async stop(): Promise<void> {
    await this.client.destroy();
  }

  // --- WhatsApp Specific Methods (for MCP and Commands) ---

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
    this.ensureReady();
    const chats = await this.client.getChats();
    return chats.map(c => ({
      id: c.id._serialized,
      name: c.name,
      unreadCount: c.unreadCount,
      isGroup: c.isGroup
    }));
  }

  async getChatHistory(chatId: string, limit: number = 10) {
    this.ensureReady();
    const target = this.formatChatId(chatId);
    const chat = await this.client.getChatById(target);
    const messages = await chat.fetchMessages({ limit });
    return messages.map(m => ({
      from: m.from,
      body: m.body,
      timestamp: m.timestamp * 1000,
      fromMe: m.fromMe
    }));
  }

  getReadyStatus(): boolean {
    return this.isReady;
  }

  private ensureReady() {
    if (!this.isReady) {
      throw new Error('WhatsApp não está pronto. Por favor, escaneie o QR Code e aguarde.');
    }
  }

  private formatChatId(chatId: string): string {
    if (chatId.includes('@')) return chatId;
    return `${chatId}@c.us`;
  }
}
