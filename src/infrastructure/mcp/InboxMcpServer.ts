import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';

export interface InboxMcpServerOptions {
  inbox: IInboxRepository;
  /** Envia a mensagem da IA para o chat no Telegram (já ligado ao chat desta sessão). */
  sendToChat: (text: string) => Promise<void>;
  /** Definido quando send_message for chamado, para fallback no caso de uso. */
  sentViaMcpRef?: { current: boolean };
}

/**
 * Cria o MCP server do inbox. A IA usa read_inbox(chat_id) para ler mensagens
 * e send_message(text) para enviar a resposta no chat.
 */
export function createInboxMcpServer(options: InboxMcpServerOptions) {
  const { inbox, sendToChat, sentViaMcpRef } = options;

  const readInboxTool = tool(
    'read_inbox',
    'Lê as mensagens pendentes do inbox de um chat. Use esta ferramenta para ver o que o usuário enviou no Telegram. O chat_id é o identificador do chat (ex.: o valor numérico que você recebeu no prompt).',
    { chat_id: z.string() },
    async (args) => {
      const messages = inbox.getAndClear(args.chat_id);
      const text =
        messages.length === 0
          ? 'Nenhuma mensagem nova no inbox.'
          : messages
              .map(
                (m, i) =>
                  `[${i + 1}] ${m.username ? `@${m.username} ` : ''}(${new Date(m.timestamp).toISOString()}): ${m.text}`
              )
              .join('\n');
      return { content: [{ type: 'text', text }] };
    }
  );

  const sendMessageTool = tool(
    'send_message',
    'Envia sua resposta para o usuário no Telegram. Use esta ferramenta para mandar sua mensagem final ao usuário no chat. Passe o texto completo da sua resposta.',
    { text: z.string() },
    async (args) => {
      if (sentViaMcpRef) sentViaMcpRef.current = true;
      await sendToChat(args.text);
      return { content: [{ type: 'text', text: 'Mensagem enviada.' }] };
    }
  );

  return createSdkMcpServer({
    name: 'inbox',
    version: '1.0.0',
    tools: [readInboxTool, sendMessageTool],
  });
}
