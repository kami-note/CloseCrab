import { QwenAssistantAdapter } from './src/infrastructure/qwen/QwenAssistantAdapter.js';
import { QwenTranslationAdapter } from './src/infrastructure/qwen/QwenTranslationAdapter.js';
import { OllamaEmbeddingAdapter } from './src/infrastructure/embedding/OllamaEmbeddingAdapter.js';
import { config } from './src/config/env.js';

async function test() {
  console.log('--- Testando RAG Local (Ollama + Qwen Translation) ---');

  // 1. Testar Assistente
  const assistant = new QwenAssistantAdapter({
    cwd: config.qwen.cwd,
    model: config.qwen.model,
  });
  
  console.log('\n[1/3] Testando Qwen Assistant...');
  const available = await assistant.isAvailable();
  console.log('Qwen disponível:', available);
  if (!available) {
    console.error('ERRO: Qwen não disponível. Verifique a instalação do qwen-code.');
    return;
  }

  // 2. Testar Tradução (Qwen)
  console.log('\n[2/3] Testando Qwen Translation (PT-BR -> EN)...');
  const translator = new QwenTranslationAdapter(assistant);
  const textToTranslate = 'O gato está em cima do telhado.';
  const translated = await translator.translate(textToTranslate, 'pt', 'en');
  console.log(`Original: "${textToTranslate}"`);
  console.log(`Traduzido: "${translated}"`);

  // 3. Testar Embedding (Ollama)
  console.log('\n[3/3] Testando Ollama Embedding...');
  // Nota: config.rag.embeddingModel deve ser um modelo que você tem no Ollama
  const ollama = new OllamaEmbeddingAdapter({
    baseUrl: config.rag.embeddingOllamaBaseUrl,
    model: config.rag.embeddingModel 
  });
  
  console.log(`Usando modelo: ${config.rag.embeddingModel} em ${config.rag.embeddingOllamaBaseUrl}`);
  const vector = await ollama.embed(translated);
  
  if (vector.length > 0) {
    console.log(`SUCESSO: Embedding gerado! Dimensões: ${vector.length}`);
    console.log('Primeiros 5 valores:', vector.slice(0, 5));
  } else {
    console.error('ERRO: Vetor de embedding está vazio. Verifique se o Ollama está rodando e se você executou "ollama pull ' + config.rag.embeddingModel + '"');
  }
}

test().catch(console.error);
