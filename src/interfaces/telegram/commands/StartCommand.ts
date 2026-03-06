import type { TelegramCommand, TelegramCommandContext } from '../TelegramCommand.js';

export class StartCommand implements TelegramCommand {
  readonly command = 'start';
  readonly description = 'Inicia o bot';

  async execute(ctx: TelegramCommandContext): Promise<void> {
    await ctx.reply(
      'Olá! Sou um bot conectado ao Qwen. Envie qualquer pergunta ou tarefa em texto que eu processarei com o assistente.\n\nUse /meuid para ver seu Chat ID.'
    );
  }
}
