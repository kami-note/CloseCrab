import type { TelegramCommand, TelegramCommandContext } from '../TelegramCommand.js';
import type { IUserRepository } from '../../../domain/ports/IUserRepository.js';
import type { IMessagingClient } from '../../../domain/ports/IMessagingClient.js';

export class RegisterCommand implements TelegramCommand {
  readonly command = 'register';
  readonly description = 'Solicita acesso ao bot';

  constructor(
    private readonly userRepository: IUserRepository,
    private readonly messaging: IMessagingClient,
    private readonly adminChatIds: string[] | null
  ) {}

  async execute(ctx: TelegramCommandContext): Promise<void> {
    const { chatId, username } = ctx.message;
    
    const existing = await this.userRepository.findById(chatId);
    if (existing) {
      if (existing.isAuthorized) {
        await ctx.reply('Você já está autorizado a usar o bot.');
      } else {
        await ctx.reply('Sua solicitação ainda está pendente de aprovação.');
      }
      return;
    }

    await this.userRepository.save({
      id: chatId,
      username,
      isAuthorized: false,
      registeredAt: Date.now(),
    });

    await ctx.reply('Sua solicitação de acesso foi enviada. Por favor, aguarde a aprovação do administrador.');

    // Notificar admin
    const adminId = this.adminChatIds?.[0];
    if (adminId) {
      await this.messaging.sendText(
        adminId,
        `Nova solicitação de acesso:\nID: <code>${chatId}</code>\nUsername: @${username || 'N/A'}\n\nUse <code>/approve ${chatId}</code> para autorizar.`
      );
    }
  }
}
