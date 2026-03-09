import { QwenAssistantAdapter } from './src/infrastructure/qwen/QwenAssistantAdapter.js';
import { config } from './src/config/env.js';

async function test() {
  console.log('Testando QwenAssistantAdapter...');
  console.log('Config:', JSON.stringify(config.qwen, null, 2));
  
  const assistant = new QwenAssistantAdapter({
    cwd: config.qwen.cwd,
    model: config.qwen.model,
    maxSessionTurns: config.qwen.maxSessionTurns,
  });

  console.log('Chamando isAvailable()...');
  const available = await assistant.isAvailable();
  console.log('Disponível:', available);
}

test().catch(console.error);
