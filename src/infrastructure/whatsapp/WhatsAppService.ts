import pkg from 'whatsapp-web.js';
const { Client, LocalAuth } = pkg;
import qrcodeTerminal from 'qrcode-terminal';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import os from 'os';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';

export interface WhatsAppServiceOptions {
  inbox: IInboxRepository;
  /** Callback opcional chamado quando um novo QR Code é gerado (retorna o caminho do arquivo .png). */
  onQr?: (qrPath: string) => Promise<void>;
}

export class WhatsAppService {
  private client: pkg.Client;
  private readonly inbox: IInboxRepository;
  private isReady = false;

  constructor(options: WhatsAppServiceOptions) {
    const { inbox, onQr } = options;
    this.inbox = inbox;
    this.client = new Client({
      authStrategy: new LocalAuth(),
      puppeteer: {
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      },
    });

    this.client.on('qr', async (qr) => {
      console.log('--- WHATSAPP QR CODE ---');
      qrcodeTerminal.generate(qr, { small: true });
      console.log('Escaneie o QR Code acima com seu WhatsApp.');

      if (onQr) {
        try {
          const qrPath = path.join(os.tmpdir(), `whatsapp-qr-${Date.now()}.png`);
          await QRCode.toFile(qrPath, qr);
          await onQr(qrPath);
          // Opcional: remover o arquivo após o envio é responsabilidade de quem envia ou do temporário do SO.
        } catch (err) {
          console.error('Erro ao gerar imagem do QR Code:', err);
        }
      }
    });

    this.client.on('ready', () => {
      console.log('WhatsApp is ready!');
      this.isReady = true;
    });

    this.client.on('message', async (msg) => {
      // Armazena no inbox "whatsapp" para consulta pela IA.
      // O userId será o remetente do WhatsApp.
      console.log(`[WhatsApp] Nova mensagem de ${msg.from}: ${msg.body.slice(0, 30)}...`);
      this.inbox.push('whatsapp_global', {
        text: msg.body,
        userId: msg.from,
        username: (await msg.getContact()).pushname || msg.from,
      });
    });
  }

  async start(): Promise<void> {
    await this.client.initialize();
  }

  async stop(): Promise<void> {
    await this.client.destroy();
  }

  async sendMessage(to: string, text: string): Promise<void> {
    if (!this.isReady) throw new Error('WhatsApp não está pronto.');
    // Garante que o número termine com @c.us se for um número individual
    const chatId = to.includes('@') ? to : `${to}@c.us`;
    await this.client.sendMessage(chatId, text);
  }

  async getChats() {
    if (!this.isReady) throw new Error('WhatsApp não está pronto.');
    const chats = await this.client.getChats();
    return chats.map(c => ({
      id: c.id._serialized,
      name: c.name,
      unreadCount: c.unreadCount,
      isGroup: c.isGroup
    }));
  }

  async getChatHistory(chatId: string, limit: number = 10) {
    if (!this.isReady) throw new Error('WhatsApp não está pronto.');
    const chat = await this.client.getChatById(chatId);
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
}
