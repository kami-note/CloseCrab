import { query } from '@qwen-code/sdk';
import readline from 'readline';
import path from 'path';
import { config } from './src/config/env.js';

/**
 * Script de Chat Qwen com Gerenciamento de Subprocesso.
 * Usa a mesma config centralizada (src/config/env.ts) que o app principal.
 */

function getEnvForSubprocess(): Record<string, string> {
  const nodeDir = path.dirname(process.execPath);
  const pathEnv = `${nodeDir}:${config.qwen.pathEnv}`;
  const env: Record<string, string> = { ...process.env, PATH: pathEnv };
  const dashscope = config.qwen.getDashscopeApiKey();
  const openai = config.qwen.getOpenaiApiKey();
  if (dashscope) env.DASHSCOPE_API_KEY = dashscope;
  if (openai) env.OPENAI_API_KEY = openai;
  return env;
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
          cwd: config.qwen.cwd,
          env: getEnvForSubprocess(),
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
