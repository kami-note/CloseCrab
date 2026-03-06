import { createApp } from './app/createApp.js';

/**
 * Ponto de entrada: Composition Root monta a aplicação;
 * em seguida registramos o handler e iniciamos o cliente de mensagens.
 */
async function main(): Promise<void> {
  const app = createApp();
  app.messaging.onMessage((msg) => app.controller.handle(msg));

  // Primeiro garantimos o bot do Telegram no ar
  await app.messaging.start();

  // Registrar comandos no Telegram, se suportado (em background para não travar a subida se a API der timeout)
  if (app.messaging.setCommands) {
    const commands = app.controller.getCommands();
    app.messaging.setCommands(commands).catch((err: unknown) => {
      const code = err && typeof err === 'object' && 'code' in err ? (err as { code?: string }).code : undefined;
      console.warn(`Aviso: não foi possível registrar os comandos no Telegram (menu do bot). O bot segue ativo.${code ? ` (${code})` : ''}`);
    });
  }

  // Iniciamos o WhatsApp em segundo plano para não travar o início
  if (app.whatsapp) {
    app.whatsapp.start().catch((err) => {
      console.error('Erro ao iniciar WhatsApp em background:', err);
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
