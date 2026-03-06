import type { TelegramCommand, TelegramCommandContext } from '../TelegramCommand.js';
import type { IUserRepository } from '../../../domain/ports/IUserRepository.js';
import type { IMessagingClient } from '../../../domain/ports/IMessagingClient.js';

export class ApproveCommand implements TelegramCommand {
  readonly command = 'approve';
  readonly description = 'Autoriza um usuário pelo Chat ID (apenas admin)';

  constructor(
    private readonly userRepository: IUserRepository,
    private readonly messaging: IMessagingClient,
    private readonly adminChatIds: string[] | null
  ) {}

  async execute(ctx: TelegramCommandContext): Promise<void> {
    const { chatId, text } = ctx.message;
    
    // 1. Verificar se quem enviou é admin
    if (!this.adminChatIds?.includes(chatId)) {
      await ctx.reply('Você não tem permissão para usar este comando.');
      return;
    }

    // 2. Extrair ID do usuário do comando (ex: /approve 12345)
    const parts = text.split(' ');
    if (parts.length < 2) {
      await ctx.reply('Uso correto: /approve <ChatId>');
      return;
    }

    const targetUserId = parts[1];
    const user = await this.userRepository.findById(targetUserId);

    if (!user) {
      await ctx.reply(`Usuário com ID ${targetUserId} não encontrado no registro.`);
      return;
    }

    if (user.isAuthorized) {
      await ctx.reply(`Usuário ${targetUserId} já está autorizado.`);
      return;
    }

    // 3. Autorizar e avisar o usuário
    user.isAuthorized = true;
    await this.userRepository.save(user);

    await ctx.reply(`Usuário ${targetUserId} foi autorizado com sucesso.`);

    await this.messaging.sendText(
      targetUserId,
      'Seu acesso foi aprovado pelo administrador! Agora você pode usar o bot normalmente.'
    );
  }
}
