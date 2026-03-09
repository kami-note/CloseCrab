import { query } from '@qwen-code/sdk';
import readline from 'readline';
import path from 'path';

/**
 * Script de Chat Qwen com Gerenciamento de Subprocesso.
 * Este script isola a lógica de ambiente para garantir que o 
 * SDK do Qwen consiga disparar o subprocesso do CLI corretamente.
 */

/** 
 * Prepara o PATH para que o subprocesso encontre o "node".
 * Essencial para quem usa nvm ou gerenciadores de versão.
 */
function getEnvWithPath(): Record<string, string> {
  const nodeDir = path.dirname(process.execPath);
  const base = process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
  return { ...process.env, PATH: `${nodeDir}:${base}` };
}

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: true
});

console.log('\x1b[36m%s\x1b[0m', '--- Qwen Subprocess Chat ---');
console.log('Ambiente configurado para encontrar o executável em:', process.execPath);
console.log('Digite "sair" para encerrar.\n');

async function ask() {
  rl.question('\x1b[32mVocê:\x1b[0m ', async (input) => {
    if (input.toLowerCase() === 'sair' || input.toLowerCase() === 'exit') {
      console.log('Até logo!');
      rl.close();
      return;
    }

    try {
      process.stdout.write('\x1b[35mQwen:\x1b[0m ');
      
      // Chamada do SDK que gerencia o subprocesso internamente
      const stream = query({
        prompt: input,
        options: {
          cwd: process.cwd(),
          // Passamos explicitamente o ambiente corrigido para o spawn do SDK
          env: getEnvWithPath(),
          // Se o SDK não encontrar o CLI embutido, você poderia apontar aqui:
          // pathToQwenExecutable: 'qwen', 
        } as any
      });

      for await (const chunk of stream) {
        if (chunk.type === 'assistant') {
          const msg = chunk as any;
          const content = msg.message?.content;
          
          if (typeof content === 'string') {
            process.stdout.write(content);
          } else if (Array.isArray(content)) {
            for (const block of content) {
              if (block.type === 'text') {
                process.stdout.write(block.text || '');
              }
            }
          }
        }
      }
      
      process.stdout.write('\n\n');
    } catch (error) {
      console.error('\n\x1b[31mErro no subprocesso:\x1b[0m', error);
    }

    ask();
  });
}

ask();
