import { config } from './config/env.js';
import { createApp } from './app/createApp.js';
import { createQwenAssistant } from './infrastructure/qwen/createQwenAssistant.js';

/**
 * Ponto de entrada: Composition Root monta a aplicação.
 * O assistente Qwen é criado aqui e injetado; o core não depende do Qwen.
 */
async function main(): Promise<void> {
  console.log('[Main] Inicializando CloseCrab Multi-Plataforma...');

  const { assistant, getHealthInfo } = createQwenAssistant({
    cwd: config.qwen.cwd,
    model: config.qwen.model,
    maxSessionTurns: config.qwen.maxSessionTurns,
  });

  const app = createApp({ assistant });

  // Verificação explícita do assistente e status de auth (health info do Qwen)
  console.log('[Main] Verificando assistente (Qwen CLI)...');
  const ok = await assistant.isAvailable();
  if (ok) {
    console.log('[Main] Assistente está pronto para uso.');
  } else {
    console.warn('[Main] AVISO: Assistente não está disponível ou requer login.');
    const health = getHealthInfo();
    if (health.lastAuthError) {
      console.warn(`[Main] Detalhes do erro de Auth:\n${health.lastAuthError}`);
      console.warn('[Main] Verifique os logs acima para links de login OAuth se estiver em ambiente interativo.');
    }
  }

  // 1. Configura Handlers Globais de Mensagens
  app.messaging.onMessage(async (msg) => {
    await app.controller.handle(msg).catch(err => {
      console.error('[Main] Erro ao processar mensagem do Telegram:', err);
    });
  });

  // 2. "Thread" Isolada do WhatsApp
  const startWhatsApp = async () => {
    if (!app.whatsapp) return;
    
    console.log('[Main] Lançando serviço do WhatsApp...');
    try {
      await app.whatsapp.start();
    } catch (err) {
      console.error('[Main] Falha fatal no serviço do WhatsApp:', err);
      // Aqui poderíamos ter uma lógica de restart de serviço se necessário
    }
  };

  // 3. "Thread" Isolada do Telegram
  const startTelegram = async () => {
    console.log('[Main] Lançando serviço do Telegram...');
    try {
      await app.messaging.start();
      
      // Registrar comandos no Telegram
      if (app.messaging.setCommands) {
        const commands = app.controller.getCommands();
        await app.messaging.setCommands(commands).catch((err: unknown) => {
          const code = err && typeof err === 'object' && 'code' in err ? (err as { code?: string }).code : undefined;
          console.warn(`[Main] Aviso: comandos Telegram não registrados.${code ? ` (${code})` : ''}`);
        });
      }
    } catch (err) {
      console.error('[Main] Falha fatal no serviço do Telegram:', err);
    }
  };

  // Inicia os serviços em PARALELO e de forma DESACOPLADA
  // Não usamos "await" para que um não trave o outro.
  startWhatsApp();
  startTelegram();
  
  console.log('[Main] Threads de serviço disparadas com sucesso.');
}

// Global Process Error Handlers para garantir estabilidade
process.on('uncaughtException', (err) => {
  console.error('[Process] UNCAUGHT EXCEPTION:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] UNHANDLED REJECTION:', reason);
});

main().catch((err) => {
  console.error('[Main] Erro fatal na subida:', err);
  process.exit(1);
});
