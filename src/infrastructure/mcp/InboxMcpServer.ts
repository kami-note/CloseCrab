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

/** Mensagens mais antigas que isso são desconsideradas no read_inbox. */
const INBOX_MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000; // 2 dias

/** Retorna "há X" em português (ex.: "há 2 minutos", "há 1 hora"). */
function timeAgo(ms: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const sec = Math.floor(diff / 1000);
  const min = Math.floor(sec / 60);
  const hour = Math.floor(min / 60);
  const day = Math.floor(hour / 24);
  if (day > 0) return `há ${day} ${day === 1 ? 'dia' : 'dias'}`;
  if (hour > 0) return `há ${hour} ${hour === 1 ? 'hora' : 'horas'}`;
  if (min > 0) return `há ${min} ${min === 1 ? 'minuto' : 'minutos'}`;
  if (sec > 0) return `há ${sec} ${sec === 1 ? 'segundo' : 'segundos'}`;
  return 'agora';
}

/**
 * Cria o MCP server do inbox. A IA usa read_inbox(chat_id) para ler mensagens
 * e send_message(text) para enviar a resposta no chat.
 */
export function createInboxMcpServer(options: InboxMcpServerOptions) {
  const { inbox, sendToChat, sentViaMcpRef } = options;

  const readInboxTool = tool(
    'read_inbox',
    'Lê as mensagens pendentes do inbox de um chat. Use esta ferramenta para ver o que o usuário enviou no Telegram. O chat_id é o identificador do chat (ex.: o valor numérico que você recebeu no prompt). Retorna data/hora de cada mensagem e há quanto tempo foi enviada.',
    { chat_id: z.string() },
    async (args) => {
      const all = inbox.getAndClear(args.chat_id);
      const now = Date.now();
      const messages = all.filter((m) => now - m.timestamp <= INBOX_MAX_AGE_MS);
      const text =
        messages.length === 0
          ? 'Nenhuma mensagem nova no inbox.'
          : messages
              .map((m, i) => {
                const date = new Date(m.timestamp);
                const dataStr = date.toLocaleString('pt-BR');
                const ago = timeAgo(m.timestamp, now);
                return `[${i + 1}] ${m.username ? `@${m.username} ` : ''}${dataStr} (${ago}): ${m.text}`;
              })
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
