import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { WhatsAppClientAdapter } from '../whatsapp/WhatsAppClientAdapter.js';

export interface WhatsAppMcpServerOptions {
  whatsappClient: WhatsAppClientAdapter;
  inbox: IInboxRepository;
}

/** Mensagens mais antigas que isso são desconsideradas no read_whatsapp_inbox. */
const INBOX_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000; // 2 dias

export function createWhatsAppMcpServer(options: WhatsAppMcpServerOptions) {
  const { whatsappClient, inbox } = options;

  const readInboxTool = tool(
    'read_whatsapp_inbox',
    'Lê mensagens pendentes recebidas no WhatsApp. Use esta ferramenta para ver se alguém te enviou algo no WhatsApp. Retorna o remetente, o texto da mensagem e há quanto tempo foi enviada.',
    {},
    async () => {
      if (!whatsappClient.getReadyStatus()) {
        return { content: [{ type: 'text', text: 'WhatsApp ainda não está pronto/conectado.' }] };
      }
      const messages = inbox.getAndClear('whatsapp_global');
      const now = Date.now();
      const text =
        messages.length === 0
          ? 'Nenhuma mensagem nova no inbox do WhatsApp.'
          : messages
              .map((m, i) => {
                const date = new Date(m.timestamp);
                const dataStr = date.toLocaleString('pt-BR');
                const diff = now - m.timestamp;
                const min = Math.floor(diff / 60000);
                return `[${i + 1}] De: ${m.username || m.userId} (${dataStr} - há ${min} min): ${m.text}`;
              })
              .join('\n');
      return { content: [{ type: 'text', text }] };
    }
  );

  const sendMessageTool = tool(
    'send_whatsapp_message',
    'Envia uma mensagem de texto para um número ou ID do WhatsApp. Passe o número no formato internacional sem o sinal de + (ex.: 5511999998888) ou o ID completo (ex.: 5511999998888@c.us).',
    {
      to: z.string().describe('Número (ex: 5511...) ou ID do chat do WhatsApp'),
      text: z.string().describe('Mensagem a enviar'),
    },
    async (args) => {
      try {
        await whatsappClient.sendText(args.to, args.text);
        return { content: [{ type: 'text', text: `Mensagem enviada para ${args.to}.` }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao enviar mensagem: ${err.message}` }] };
      }
    }
  );

  const listChatsTool = tool(
    'list_whatsapp_chats',
    'Lista os chats recentes do WhatsApp. Útil para descobrir o ID de um grupo ou contato para usar em outras ferramentas.',
    {},
    async () => {
      try {
        const chats = await whatsappClient.getChats();
        const text =
          chats.length === 0
            ? 'Nenhum chat encontrado.'
            : chats
                .slice(0, 20)
                .map((c) => `- [${c.isGroup ? 'GRUPO' : 'CONTATO'}] ${c.name} (ID: ${c.id}) ${c.unreadCount > 0 ? `[${c.unreadCount} não lidas]` : ''}`)
                .join('\n');
        return { content: [{ type: 'text', text }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao listar chats: ${err.message}` }] };
      }
    }
  );

  const getChatHistoryTool = tool(
    'get_whatsapp_chat_history',
    'Busca o histórico recente de mensagens de um chat específico do WhatsApp. Use quando uma mensagem nova for ambígua ou parecer resposta a algo anterior. Passe o ID do chat e opcionalmente o limite de mensagens (padrão 10). O retorno inclui se a mensagem tem mídia (hasMedia: true) e o id da mensagem.',
    {
      chat_id: z.string().describe('ID do chat do WhatsApp (ex: 5511...@c.us)'),
      limit: z.number().min(1).max(50).optional().describe('Número de mensagens a buscar. Padrão: 10'),
    },
    async (args) => {
      try {
        const msgs = await whatsappClient.getChatHistory(args.chat_id, args.limit);
        const text =
          msgs.length === 0
            ? 'Histórico vazio.'
            : msgs
                .map((m) => {
                  const date = new Date(m.timestamp).toLocaleString('pt-BR');
                  return `[${date}] ID: ${m.id} | ${m.fromMe ? 'EU' : 'CONTATO'}: ${m.body}${m.hasMedia ? ' [CONTÉM MÍDIA]' : ''}`;
                })
                .join('\n');
        return { content: [{ type: 'text', text }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao buscar histórico: ${err.message}` }] };
      }
    }
  );

  const downloadMediaTool = tool(
    'download_whatsapp_media',
    'Baixa o arquivo (PDF, imagem, etc.) de uma mensagem específica do WhatsApp. Você deve passar o chat_id e o message_id (que você obtém no get_whatsapp_chat_history). Retorna o caminho local do arquivo baixado.',
    {
      chat_id: z.string().describe('ID do chat do WhatsApp'),
      message_id: z.string().describe('ID da mensagem (id retornado no histórico)'),
    },
    async (args) => {
      try {
        const filePath = await whatsappClient.downloadMessageMedia(args.chat_id, args.message_id);
        return { content: [{ type: 'text', text: `Arquivo baixado com sucesso em: ${filePath}` }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao baixar arquivo: ${err.message}` }] };
      }
    }
  );

  const sendImageTool = tool(
    'send_whatsapp_image',
    'Envia uma imagem (PNG, JPG) para um contato ou grupo do WhatsApp.',
    {
      to: z.string().describe('ID do chat do WhatsApp'),
      pathOrUrl: z.string().describe('Caminho local ou URL da imagem'),
      caption: z.string().optional().describe('Legenda opcional para a imagem'),
    },
    async (args) => {
      try {
        await whatsappClient.sendImage(args.to, args.pathOrUrl, args.caption);
        return { content: [{ type: 'text', text: `Imagem enviada para ${args.to}.` }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao enviar imagem: ${err.message}` }] };
      }
    }
  );

  const sendStickerTool = tool(
    'send_whatsapp_sticker',
    'Envia um sticker (figurinha) para um contato ou grupo do WhatsApp.',
    {
      to: z.string().describe('ID do chat do WhatsApp'),
      pathOrUrl: z.string().describe('Caminho local ou URL do sticker (.webp)'),
    },
    async (args) => {
      try {
        await whatsappClient.sendSticker(args.to, args.pathOrUrl);
        return { content: [{ type: 'text', text: `Sticker enviado para ${args.to}.` }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao enviar sticker: ${err.message}` }] };
      }
    }
  );

  return createSdkMcpServer({
    name: 'whatsapp',
    version: '1.0.0',
    tools: [
      readInboxTool,
      sendMessageTool,
      listChatsTool,
      getChatHistoryTool,
      downloadMediaTool,
      sendImageTool,
      sendStickerTool,
    ],
  });
}
