import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import fs from 'fs';
import path from 'path';

export interface ConfigMcpServerOptions {
  envFilePath: string;
}

export function createConfigMcpServer(options: ConfigMcpServerOptions) {
  const { envFilePath } = options;

  const updateEnvTool = tool(
    'update_env_variable',
    'Atualiza ou cria uma variável de configuração no arquivo .env. Use para mudar tokens, chaves de API ou IDs permitidos.',
    {
      key: z.string().describe('Nome da variável (ex: TELEGRAM_BOT_TOKEN)'),
      value: z.string().describe('Novo valor para a variável'),
    },
    async (args) => {
      try {
        let content = '';
        if (fs.existsSync(envFilePath)) {
          content = fs.readFileSync(envFilePath, 'utf-8');
        }

        const lines = content.split('\n');
        const keyPattern = new RegExp(`^${args.key}=`);
        let found = false;

        const newLines = lines.map((line) => {
          if (keyPattern.test(line)) {
            found = true;
            return `${args.key}=${args.value}`;
          }
          return line;
        });

        if (!found) {
          newLines.push(`${args.key}=${args.value}`);
        }

        fs.writeFileSync(envFilePath, newLines.join('\n'), 'utf-8');
        return { content: [{ type: 'text', text: `Variável ${args.key} atualizada com sucesso no .env.` }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao atualizar .env: ${err.message}` }] };
      }
    }
  );

  const restartBotTool = tool(
    'restart_bot',
    'Reinicia o processo do bot. Útil após mudar o token do Telegram no .env. Nota: O bot ficará offline por alguns segundos e retornará se estiver usando PM2 ou Systemd.',
    {},
    async () => {
      setTimeout(() => process.exit(0), 1000);
      return { content: [{ type: 'text', text: 'Reiniciando o bot em 1 segundo...' }] };
    }
  );

  return createSdkMcpServer({
    name: 'config',
    version: '1.0.0',
    tools: [updateEnvTool, restartBotTool],
  });
}
