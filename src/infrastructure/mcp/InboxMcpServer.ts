import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import type { IInboxRepository } from '../../domain/ports/IInboxRepository.js';
import type { IFactualMemoryRepository } from '../../domain/ports/IFactualMemoryRepository.js';
import type { StickerService } from '../stickers/StickerService.js';
import type { StickerEntry } from '../../domain/entities/StickerEntry.js';

export interface InboxMcpServerOptions {
  inbox: IInboxRepository;
  /** Envia a mensagem da IA para o chat no Telegram (já ligado ao chat desta sessão). */
  sendToChat: (text: string) => Promise<void>;
  /** Definido quando send_message for chamado, para fallback no caso de uso. */
  sentViaMcpRef?: { current: boolean };
  /** Preenchido com a figurinha enviada (id, name, sentiment) para gravar no histórico. */
  sentStickerRef?: { current: StickerEntry | null };
  /** Serviço de figurinhas: listagem paginada e envio. Se omitido, ferramentas de sticker não são expostas. */
  stickerService?: StickerService;
  /** Envia figurinha ao chat (id da figurinha, ex: "1-5"). Só usado se stickerService for passado. */
  sendStickerToChat?: (stickerId: string) => Promise<void>;
  /** Envia um arquivo local ao chat. */
  sendFileToChat?: (filePath: string, caption?: string) => Promise<void>;
  /** Repositório de memória factual + chatId para a IA registrar fatos (save_fact, list_facts). */
  factualMemory?: {
    repo: IFactualMemoryRepository;
    chatId: string;
    /** Quando definido, save_fact traduz e gera embedding antes de salvar. */
    enrichFactForSave?: (fact: string, category?: string) => Promise<{
      fact: string;
      category?: string;
      embedding?: number[];
    }>;
  };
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
  const {
    inbox,
    sendToChat,
    sentViaMcpRef,
    sentStickerRef,
    stickerService,
    sendStickerToChat,
    sendFileToChat,
    factualMemory,
  } = options;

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
    'Envia sua resposta para o usuário no Telegram. Use texto simples (sem Markdown: sem **, *, _, `, listas em markdown, etc.). Passe o texto completo da sua resposta, conciso e com boa gramática.',
    { text: z.string() },
    async (args) => {
      if (sentViaMcpRef) sentViaMcpRef.current = true;
      await sendToChat(args.text);
      return { content: [{ type: 'text', text: 'Mensagem enviada.' }] };
    }
  );

  const sendFileTool = tool(
    'send_local_file',
    'Envia um arquivo local do servidor (que você encontrou no histórico ou gerou) para o usuário no Telegram. Você deve passar o caminho absoluto do arquivo (file_path) e opcionalmente uma legenda (caption). Use para entregar documentos, imagens ou outros anexos que o usuário solicitou.',
    {
      file_path: z.string().describe('Caminho absoluto do arquivo no servidor'),
      caption: z.string().optional().describe('Legenda opcional para o arquivo'),
    },
    async (args) => {
      if (!sendFileToChat) {
        return { content: [{ type: 'text', text: 'Erro: O envio de arquivos não está disponível neste chat.' }] };
      }
      try {
        await sendFileToChat(args.file_path, args.caption);
        if (sentViaMcpRef) sentViaMcpRef.current = true;
        return { content: [{ type: 'text', text: `Arquivo "${args.file_path}" enviado com sucesso.` }] };
      } catch (err: any) {
        return { content: [{ type: 'text', text: `Erro ao enviar arquivo: ${err.message}` }] };
      }
    }
  );

  type ToolsParam = Parameters<typeof createSdkMcpServer>[0]['tools'];
  type SdkTool = NonNullable<ToolsParam> extends (infer E)[] ? E : never;
  const memoryTools: SdkTool[] = [];
  if (factualMemory) {
    const { repo, chatId } = factualMemory;
    memoryTools.push(
      tool(
        'save_fact',
        'Registra um fato na memória factual deste chat (ex.: preferência do usuário, nome, dado mencionado). Use para não esquecer informações importantes e não repetir perguntas. Passe o texto do fato e opcionalmente uma categoria (ex.: preferência, lembrete, dado_pessoal).',
        {
          fact: z.string().describe('Texto do fato a memorizar'),
          category: z.string().optional().describe('Categoria opcional (ex.: preferência, lembrete)'),
        },
        async (args) => {
          const fact = args.fact.trim();
          const category = args.category?.trim();
          if (!fact) {
            return {
              content: [{ type: 'text', text: 'Texto do fato não pode ser vazio. Escreva o que deseja memorizar.' }],
            };
          }
          const toAdd = factualMemory.enrichFactForSave
            ? await factualMemory.enrichFactForSave(fact, category).catch(() => ({ fact, ...(category ? { category } : {}) }))
            : { fact, ...(category ? { category } : {}) };
          const entry = await repo.add(chatId, toAdd);
          return {
            content: [
              {
                type: 'text',
                text: `Fato registrado (id: ${entry.id}). Será incluído no contexto das próximas mensagens.`,
              },
            ],
          };
        }
      ),
      tool(
        'list_facts',
        'Lista os fatos da memória factual com paginação. Com muitos fatos, use page e page_size (ex.: page=1, page_size=20). Opcionalmente filtre por category (ex.: preferência, lembrete). Os mais antigos vêm primeiro.',
        {
          page: z.number().min(1).optional().describe('Página (1-based). Padrão: 1'),
          page_size: z.number().min(1).max(100).optional().describe('Itens por página. Padrão: 20'),
          category: z.string().optional().describe('Filtrar por categoria (ex.: preferência, lembrete)'),
        },
        async (args) => {
          let entries = await repo.getForChat(chatId);
          if (args.category?.trim()) {
            const cat = args.category.trim().toLowerCase();
            entries = entries.filter((e) => e.category?.toLowerCase() === cat);
          }
          const total = entries.length;
          const page = args.page ?? 1;
          const pageSize = args.page_size ?? 20;
          const start = (page - 1) * pageSize;
          const pageEntries = entries.slice(start, start + pageSize);
          const text =
            total === 0
              ? 'Nenhum fato na memória deste chat.'
              : `Total: ${total} fato(s). Página ${page} (${pageEntries.length} itens):\n` +
                pageEntries
                  .map((e) => (e.category ? `- [${e.category}] ${e.fact} (id: ${e.id})` : `- ${e.fact} (id: ${e.id})`))
                  .join('\n');
          return { content: [{ type: 'text', text }] };
        }
      ),
      tool(
        'get_fact',
        'Busca um fato específico pelo id (os ids aparecem em list_facts). Use quando o usuário pedir para ver, corrigir ou lembrar um fato em particular.',
        { fact_id: z.string().describe('Id do fato (ex.: UUID retornado em list_facts ou save_fact)') },
        async (args) => {
          const entries = await repo.getForChat(chatId);
          const entry = entries.find((e) => e.id === args.fact_id.trim());
          const text = entry
            ? (entry.category ? `[${entry.category}] ${entry.fact}` : entry.fact) +
              ` (registrado em ${new Date(entry.createdAt).toLocaleString('pt-BR')})`
            : 'Fato não encontrado com esse id. Use list_facts para ver os ids disponíveis.';
          return { content: [{ type: 'text', text }] };
        }
      ),
      tool(
        'remove_fact',
        'Remove um fato da memória pelo id (os ids aparecem em list_facts). Use quando o usuário pedir para esquecer, apagar ou corrigir um fato (apague o antigo e salve o novo com save_fact).',
        { fact_id: z.string().describe('Id do fato a remover') },
        async (args) => {
          const removed = await repo.remove(chatId, args.fact_id.trim());
          const text = removed
            ? 'Fato removido da memória.'
            : 'Fato não encontrado com esse id. Use list_facts para ver os ids disponíveis.';
          return { content: [{ type: 'text', text }] };
        }
      )
    );
  }

  const stickerTools: SdkTool[] = [];
  if (stickerService && sendStickerToChat) {
    stickerTools.push(
      tool(
        'list_stickers',
        'Lista as figurinhas disponíveis com paginação. As mais usadas aparecem primeiro. Use page e page_size para navegar (ex.: page=1, page_size=10). Retorna id, name, sentiment e use_count de cada figurinha.',
        {
          page: z.number().min(1).optional().describe('Página (1-based). Padrão: 1'),
          page_size: z.number().min(1).max(50).optional().describe('Itens por página. Padrão: 10'),
        },
        async (args) => {
          const page = args.page ?? 1;
          const pageSize = args.page_size ?? 10;
          const result = await stickerService.listStickers(page, pageSize);
          const text = `Total: ${result.total} figurinhas. Página ${result.page} (${result.stickers.length} itens):\n${result.stickers
            .map(
              (s) =>
                `- id="${s.id}" name="${s.name}" sentiment="${s.sentiment}" (usos: ${s.use_count})`
            )
            .join('\n')}`;
          return { content: [{ type: 'text', text }] };
        }
      ),
      tool(
        'send_sticker',
        'Envia uma figurinha ao chat do Telegram. Use o id retornado por list_stickers (ex.: "1-5"). A figurinha mais usada aparece primeiro na listagem.',
        { sticker_id: z.string().describe('Id da figurinha (ex.: 1-5)') },
        async (args) => {
          const path = await stickerService.getStickerPath(args.sticker_id);
          if (!path) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Figurinha "${args.sticker_id}" não encontrada. Use list_stickers para ver os ids disponíveis.`,
                },
              ],
            };
          }
          await sendStickerToChat(args.sticker_id);
          await stickerService.recordUsage(args.sticker_id);
          if (sentViaMcpRef) sentViaMcpRef.current = true;
          if (sentStickerRef) {
            const entry = await stickerService.getStickerEntry(args.sticker_id);
            sentStickerRef.current = entry ?? { id: args.sticker_id, name: args.sticker_id, sentiment: '' };
          }
          return { content: [{ type: 'text', text: 'Figurinha enviada.' }] };
        }
      )
    );
  }

  const allTools: SdkTool[] = [readInboxTool, sendMessageTool, sendFileTool, ...memoryTools, ...stickerTools];
  return createSdkMcpServer({
    name: 'inbox',
    version: '1.0.0',
    tools: allTools as Parameters<typeof createSdkMcpServer>[0]['tools'],
  });
}
