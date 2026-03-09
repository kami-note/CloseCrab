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
    'Envia um e-mail para qualquer destinatário. Suporta anexos informando o caminho local do arquivo.',
    {
      to: z.string().describe('Endereço de e-mail do destinatário.'),
      subject: z.string().describe('Assunto do e-mail'),
      body: z.string().describe('Conteúdo do e-mail (texto simples)'),
      html: z.string().optional().describe('Conteúdo opcional em HTML'),
      attachments: z.array(z.object({
        filename: z.string().describe('Nome do arquivo como aparecerá no e-mail.'),
        path: z.string().describe('Caminho absoluto ou relativo do arquivo no sistema local.'),
      })).optional().describe('Lista opcional de anexos.'),
    },
    async (args) => {
      try {
        await emailService.sendEmail({
          to: args.to,
          subject: args.subject,
          text: args.body,
          html: args.html,
          attachments: args.attachments,
        });
        return {
          content: [{ type: 'text', text: `E-mail enviado com sucesso para ${args.to}${args.attachments?.length ? ` com ${args.attachments.length} anexo(s)` : ''}.` }],
        };
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Erro ao enviar e-mail: ${err.message}` }],
          isError: true,
        };
      }
    }
  );

  const listEmailsTool = tool(
    'list_emails',
    'Lista os e-mails mais recentes de uma pasta específica (ex: INBOX, Sent, ou caminhos retornados por list_folders).',
    {
      limit: z.number().optional().default(10).describe('Número máximo de e-mails para listar (padrão 10).'),
      folder: z.string().optional().default('INBOX').describe('Pasta a ser listada (padrão INBOX). Para e-mails enviados, use list_folders para achar o nome correto (ex: "Sent" ou "[Gmail]/Sent Mail").'),
    },
    async (args) => {
      try {
        const emails = await emailService.listEmails({ limit: args.limit, folder: args.folder });
        if (emails.length === 0) {
          return { content: [{ type: 'text', text: `Nenhum e-mail encontrado na pasta "${args.folder}".` }] };
        }
        
        const listText = emails.map(e => `[ID: ${e.id}] ${e.subject}\n   De: ${e.from}\n   Data: ${e.date.toLocaleString()}`).join('\n\n');
        return {
          content: [{ type: 'text', text: `E-mails em ${args.folder}:\n\n${listText}` }],
        };
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Erro ao listar e-mails: ${err.message}` }],
          isError: true,
        };
      }
    }
  );

  const readEmailTool = tool(
    'read_email',
    'Lê o conteúdo completo de um e-mail específico usando seu ID.',
    {
      id: z.string().describe('O ID do e-mail a ser lido.'),
    },
    async (args) => {
      try {
        const email = await emailService.getEmail(args.id);
        if (!email) {
          return { content: [{ type: 'text', text: `E-mail com ID ${args.id} não encontrado.` }], isError: true };
        }
        
        let content = `Assunto: ${email.subject}\nDe: ${email.from}\nData: ${email.date.toLocaleString()}\n\n---\n\n${email.text || '(Sem conteúdo de texto)'}`;
        if (email.html && (!email.text || email.text.length < 50)) {
          content += `\n\n[Nota: Este e-mail possui conteúdo HTML rico que foi omitido aqui para brevidade.]`;
        }

        return {
          content: [{ type: 'text', text: content }],
        };
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Erro ao ler e-mail: ${err.message}` }],
          isError: true,
        };
      }
    }
  );

  const searchEmailsTool = tool(
    'search_emails',
    'Pesquisa e-mails com base em critérios como assunto, remetente ou conteúdo.',
    {
      query: z.string().optional().describe('Termo de busca geral (pesquisa no assunto).'),
      subject: z.string().optional().describe('Filtrar por assunto.'),
      from: z.string().optional().describe('Filtrar por remetente.'),
      body: z.string().optional().describe('Filtrar por conteúdo no corpo do e-mail.'),
      limit: z.number().optional().default(5).describe('Limite de resultados.'),
    },
    async (args) => {
      try {
        const emails = await emailService.searchEmails(args);
        if (emails.length === 0) {
          return { content: [{ type: 'text', text: 'Nenhum e-mail encontrado para os critérios informados.' }] };
        }
        
        const listText = emails.map(e => `[ID: ${e.id}] ${e.subject}\n   De: ${e.from}\n   Data: ${e.date.toLocaleString()}`).join('\n\n');
        return {
          content: [{ type: 'text', text: `Resultados da busca:\n\n${listText}` }],
        };
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Erro ao pesquisar e-mails: ${err.message}` }],
          isError: true,
        };
      }
    }
  );

  const listFoldersTool = tool(
    'list_folders',
    'Lista todas as pastas (mailboxes) da conta de e-mail. Use para identificar o caminho da pasta de enviados, lixeira, rascunhos, etc.',
    {},
    async () => {
      try {
        const folders = await emailService.listFolders();
        if (folders.length === 0) {
          return { content: [{ type: 'text', text: 'Nenhuma pasta encontrada.' }] };
        }
        
        const listText = folders.map(f => `- ${f.name} (Caminho: "${f.path}")`).join('\n');
        return {
          content: [{ type: 'text', text: `Pastas disponíveis:\n\n${listText}` }],
        };
      } catch (err: any) {
        return {
          content: [{ type: 'text', text: `Erro ao listar pastas: ${err.message}` }],
          isError: true,
        };
      }
    }
  );

  return createSdkMcpServer({
    name: 'email',
    version: '1.2.0',
    tools: [sendEmailTool, listEmailsTool, readEmailTool, searchEmailsTool, listFoldersTool],
  });
}
