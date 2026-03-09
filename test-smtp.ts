import { config } from './src/config/env.js';
import { NodemailerEmailAdapter } from './src/infrastructure/email/NodemailerEmailAdapter.js';

async function testSmtp() {
  console.log('--- Teste de SMTP ---');
  
  if (!config.email.enabled) {
    console.error('Erro: EMAIL_ENABLED não está como true no .env');
    return;
  }

  const emailService = new NodemailerEmailAdapter({
    host: config.email.smtpHost,
    port: config.email.smtpPort,
    user: config.email.smtpUser,
    pass: config.email.smtpPass,
    from: config.email.from,
    oauth2: config.email.oauth2,
  });

  const recipient = process.argv[2] || config.email.smtpUser;

  if (!recipient) {
    console.error('Erro: Nenhum destinatário informado e EMAIL_SMTP_USER está vazio.');
    return;
  }

  console.log(`Tentando enviar e-mail de teste para: ${recipient}...`);
  const authMode = config.email.oauth2 ? 'OAuth2 (Moderna)' : 'Senha Simples';
  console.log(`Modo de Autenticação: ${authMode}`);
  console.log(`Configurações: Host=${config.email.smtpHost}, Port=${config.email.smtpPort}, User=${config.email.smtpUser}`);

  try {
    await emailService.sendEmail({
      to: recipient,
      subject: 'Teste de Configuração SMTP - CloseCrab',
      text: 'Olá! Se você está recebendo isso, a configuração de e-mail do seu bot CloseCrab está funcionando corretamente.',
      html: '<h1>Teste de Configuração SMTP</h1><p>Olá! Se você está recebendo isso, a configuração de e-mail do seu bot <strong>CloseCrab</strong> está funcionando corretamente.</p>',
    });
    console.log('✅ E-mail enviado com sucesso!');
  } catch (error: any) {
    console.error('❌ Falha ao enviar e-mail:');
    console.error(error);
  }
}

testSmtp();
