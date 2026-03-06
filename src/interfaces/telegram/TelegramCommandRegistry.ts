import type { TelegramCommand, TelegramCommandContext } from './TelegramCommand.js';

export class TelegramCommandRegistry {
  private commands: Map<string, TelegramCommand> = new Map();

  register(command: TelegramCommand): void {
    this.commands.set(command.command.toLowerCase(), command);
  }

  get(commandName: string): TelegramCommand | undefined {
    return this.commands.get(commandName.toLowerCase());
  }

  getAll(): TelegramCommand[] {
    return Array.from(this.commands.values());
  }

  isCommand(text: string): boolean {
    return text.startsWith('/');
  }

  parseCommandName(text: string): string {
    const parts = text.split(' ');
    return parts[0].slice(1).split('@')[0]; // Remove / e o bot name se houver (ex: /start@mybot)
  }

  async dispatch(context: TelegramCommandContext): Promise<boolean> {
    const { text } = context.message;
    if (!text || !this.isCommand(text)) return false;

    const commandName = this.parseCommandName(text);
    const command = this.get(commandName);

    if (command) {
      await command.execute(context);
      return true;
    }

    return false;
  }
}
