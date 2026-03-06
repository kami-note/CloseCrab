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
