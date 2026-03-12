import { config } from './config/env.js';
import { createApp } from './app/createApp.js';
import { createQwenAssistant } from './infrastructure/qwen/createQwenAssistant.js';
import { FileAuditLogger } from './infrastructure/audit/FileAuditLogger.js';
import type { IAuditLogger } from './domain/ports/IAuditLogger.js';

/** Set after createApp() so process-level handlers can log to audit. */
let auditRef: IAuditLogger | null = null;

/**
 * Ponto de entrada: Composition Root monta a aplicação.
 * O assistente Qwen é criado aqui e injetado; o core não depende do Qwen.
 */
async function main(): Promise<void> {
  console.log('[Main] Inicializando CloseCrab Multi-Plataforma...');

  const audit = new FileAuditLogger(config.audit.dir);

  const { assistant, getHealthInfo } = createQwenAssistant({
    cwd: config.qwen.cwd,
    model: config.qwen.model,
    maxSessionTurns: config.qwen.maxSessionTurns,
    audit,
    envConfig: {
      getDashscopeApiKey: config.qwen.getDashscopeApiKey,
      getOpenaiApiKey: config.qwen.getOpenaiApiKey,
      pathEnv: config.qwen.pathEnv,
    },
  });

  const app = createApp({ assistant, audit });
  auditRef = app.audit;

  // Verificação explícita do assistente e status de auth (health info do Qwen)
  console.log('[Main] Verificando assistente (Qwen CLI)...');
  const ok = await assistant.isAvailable();
  if (ok) {
    console.log('[Main] Assistente está pronto para uso.');
  } else {
    console.warn('[Main] AVISO: Assistente não está disponível ou requer login.');
    const hasApiKey = !!(config.qwen.getDashscopeApiKey() || config.qwen.getOpenaiApiKey());
    if (!hasApiKey) {
      console.warn('[Main] No Docker/headless é obrigatório definir DASHSCOPE_API_KEY ou OPENAI_API_KEY no .env (OAuth não funciona em container).');
    }
    const health = getHealthInfo();
    if (health.lastAuthError) {
      console.warn(`[Main] Detalhes do erro de Auth:\n${health.lastAuthError}`);
      if (!hasApiKey) console.warn('[Main] Defina uma das chaves no .env e reinicie o container.');
    }
  }

  // 1. Configura Handlers Globais de Mensagens
  app.messaging.onMessage(async (msg) => {
    await app.controller.handle(msg).catch(err => {
      console.error('[Main] Erro ao processar mensagem do Telegram:', err);
      auditRef?.log({
        action: 'error.main_handler',
        resource: 'telegram',
        resourceId: msg.chatId,
        actor: msg.chatId,
        details: { error: String(err).slice(0, 500) },
      }).catch(() => {});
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

// Global Process Error Handlers: log to console and to audit when available
process.on('uncaughtException', (err) => {
  console.error('[Process] UNCAUGHT EXCEPTION:', err);
  auditRef?.log({
    action: 'process.uncaught_exception',
    resource: 'process',
    resourceId: '',
    actor: 'system',
    details: { message: String(err).slice(0, 500) },
  }).catch(() => {});
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] UNHANDLED REJECTION:', reason);
  auditRef?.log({
    action: 'process.unhandled_rejection',
    resource: 'process',
    resourceId: '',
    actor: 'system',
    details: { reason: String(reason).slice(0, 500) },
  }).catch(() => {});
});

main().catch((err) => {
  console.error('[Main] Erro fatal na subida:', err);
  auditRef?.log({
    action: 'main.startup_error',
    resource: 'process',
    resourceId: '',
    actor: 'system',
    details: { message: String(err).slice(0, 500) },
  }).catch(() => {});
  process.exit(1);
});
