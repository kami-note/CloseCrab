import type { TelegramCommand, TelegramCommandContext } from '../TelegramCommand.js';
import type { TelegramCommandRegistry } from '../TelegramCommandRegistry.js';

export class HelpCommand implements TelegramCommand {
  readonly command = 'help';
  readonly description = 'Mostra a lista de comandos disponíveis';

  constructor(private readonly registry: TelegramCommandRegistry) {}

  async execute(ctx: TelegramCommandContext): Promise<void> {
    const commandsList = this.registry
      .getAll()
      .map(cmd => `/${cmd.command} - ${cmd.description}`)
      .join('\n');
    
    await ctx.reply(`Comandos disponíveis:\n\n${commandsList}`);
  }
}
