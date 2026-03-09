import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import { IEmailService } from '../../domain/ports/IEmailService.js';

export interface EmailMcpServerOptions {
  emailService: IEmailService;
}

export function createEmailMcpServer(options: EmailMcpServerOptions) {
  const { emailService } = options;

  const sendEmailTool = tool(
    'send_email',
    'Envia um e-mail para qualquer destinatário. Use para enviar notificações, relatórios, lembretes ou mensagens conforme solicitado.',
    {
      to: z.string().email().describe('Endereço de e-mail do destinatário.'),
      subject: z.string().describe('Assunto do e-mail'),
      body: z.string().describe('Conteúdo do e-mail (texto simples)'),
      html: z.string().optional().describe('Conteúdo opcional em HTML'),
    },
    async (args) => {
      try {
        await emailService.sendEmail({
          to: args.to,
          subject: args.subject,
          text: args.body,
          html: args.html,
        });
        return {
          content: [{ type: 'text', text: `E-mail enviado com sucesso para ${args.to}.` }],
        };
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Erro ao enviar e-mail: ${err.message}` }],
          isError: true,
        };
      }
    }
  );

  return createSdkMcpServer({
    name: 'email',
    version: '1.0.0',
    tools: [sendEmailTool],
  });
}
