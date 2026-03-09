import type { TelegramCommand, TelegramCommandContext } from '../TelegramCommand.js';
import type { WhatsAppClientAdapter } from '../../../infrastructure/whatsapp/WhatsAppClientAdapter.js';
import type { IMessagingClient } from '../../../domain/ports/IMessagingClient.js';

export class WhatsAppQrCommand implements TelegramCommand {
  readonly command = 'wa_qr';
  readonly description = 'Obtém o QR Code atual do WhatsApp (apenas admin)';

  constructor(
    private readonly whatsapp: WhatsAppClientAdapter | undefined,
    private readonly messaging: IMessagingClient,
    private readonly adminChatIds: string[] | null
  ) {}

  async execute(ctx: TelegramCommandContext): Promise<void> {
    const { chatId } = ctx.message;
    
    // 1. Verificar se quem enviou é admin
    if (!this.adminChatIds?.includes(chatId)) {
      await ctx.reply('Você não tem permissão para usar este comando.');
      return;
    }

    if (!this.whatsapp) {
      await ctx.reply('⚠️ O serviço de WhatsApp está desativado nas configurações (WHATSAPP_ENABLED=0).');
      return;
    }

    const status = this.whatsapp.getStatus();

    if (status === 'ready') {
      await ctx.reply('✅ WhatsApp já está conectado e pronto.');
      return;
    }

    if (status === 'initializing') {
      await ctx.reply('⏳ O WhatsApp ainda está inicializando (abrindo o navegador). Por favor, aguarde uns 20-30 segundos e tente novamente.');
      return;
    }

    if (status === 'authenticated') {
      await ctx.reply('🔄 Autenticado! O WhatsApp está carregando as conversas. Quase pronto...');
      return;
    }

    try {
      const qrPath = await this.whatsapp.generateQrImage();
      const lastTs = this.whatsapp.getLastQrTimestamp();
      
      if (!qrPath || !lastTs) {
        if (status === 'idle') {
          await ctx.reply('❌ O serviço de WhatsApp ainda não foi iniciado. Tente novamente em instantes.');
        } else {
          await ctx.reply('⚠️ Nenhum QR Code disponível no momento. Se você acabou de ligar o bot, aguarde o navegador carregar a página do WhatsApp.');
        }
        return;
      }

      const secondsAgo = Math.floor((Date.now() - lastTs) / 1000);
      let freshness = `(Gerado há ${secondsAgo}s)`;
      if (secondsAgo > 40) {
        freshness = `(⚠️ Antigo: gerado há ${secondsAgo}s. Pode expirar logo!)`;
      }

      if (this.messaging.sendImage) {
        await this.messaging.sendImage(chatId, qrPath, `Escaneie este QR Code para conectar o WhatsApp. ${freshness}`);
      } else {
        await ctx.reply(`Erro: O cliente de mensagens não suporta o envio de imagens. ${freshness}`);
      }
    } catch (err) {
      console.error('[WhatsAppQrCommand] Erro ao gerar/enviar QR Code:', err);
      await ctx.reply('Erro interno ao tentar gerar o QR Code.');
    }
  }
}
