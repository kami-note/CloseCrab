import { query } from '@qwen-code/sdk';
import readline from 'readline';

/**
 * Script simples para rodar um chat com Qwen de forma independente.
 * Requisitos:
 * 1. Ter o @qwen-code/sdk instalado (npm install @qwen-code/sdk)
 * 2. Rodar com tsx ou node (ex: npx tsx simple-chat-qwen.ts)
 */

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: true
});

console.log('\x1b[36m%s\x1b[0m', '--- Qwen Simple Chat ---');
console.log('Digite sua mensagem para começar. Digite "sair" para encerrar.\n');

async function ask() {
  rl.question('\x1b[32mVocê:\x1b[0m ', async (input) => {
    if (input.toLowerCase() === 'sair' || input.toLowerCase() === 'exit') {
      console.log('Até logo!');
      rl.close();
      return;
    }

    try {
      process.stdout.write('\x1b[35mQwen:\x1b[0m ');
      
      const stream = query({
        prompt: input,
        options: {
          // O SDK gerencia o histórico se você estiver no mesmo CWD ou passar parâmetros de sessão
          cwd: process.cwd(),
          // Se quiser usar um modelo específico:
          // model: 'qwen-max', 
        }
      });

      for await (const chunk of stream) {
        if (chunk.type === 'assistant') {
          const msg = chunk as any;
          const content = msg.message?.content;
          
          if (typeof content === 'string') {
            process.stdout.write(content);
          } else if (Array.isArray(content)) {
            // Lida com blocos de conteúdo do Qwen SDK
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
      console.error('\n\x1b[31mErro:\x1b[0m', error);
    }

    ask(); // Próxima pergunta
  });
}

ask();
