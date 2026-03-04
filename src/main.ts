import { createApp } from './app/createApp.js';

/**
 * Ponto de entrada: Composition Root monta a aplicação;
 * em seguida registramos o handler e iniciamos o cliente de mensagens.
 */
async function main(): Promise<void> {
  const app = createApp();
  app.messaging.onMessage((msg) => app.controller.handle(msg));
  await app.messaging.start();
  console.log('Bot Telegram (CloseCrab) em execução. Mensagens vão para o inbox da IA; ela lê via MCP e responde.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
