import type { StickerEntry } from '../domain/entities/StickerEntry.js';
import type { IInboxRepository } from '../domain/ports/IInboxRepository.js';
import type { IMessagingClient } from '../domain/ports/IMessagingClient.js';
import type { IMcpServersFactory, McpServersResult } from '../domain/ports/IMcpServersFactory.js';
import type { ITaskIndexRepository } from '../domain/ports/ITaskIndexRepository.js';
import type { ISubagentRunner } from '../domain/ports/ISubagentRunner.js';
import { createInboxMcpServer } from '../infrastructure/mcp/InboxMcpServer.js';
import { createCronjobMcpServer } from '../infrastructure/mcp/CronjobMcpServer.js';
import type { CronRunnerService } from '../infrastructure/tasks/CronRunnerService.js';
import type { StickerService } from '../infrastructure/stickers/StickerService.js';

export interface McpServersFactoryDeps {
  inbox: IInboxRepository;
  messaging: IMessagingClient;
  stickerService: StickerService;
  taskIndex: ITaskIndexRepository;
  cronRunner: CronRunnerService;
  /** Runner de subagentes (opcional). Se presente, spawn_subagent fica disponível para a IA. */
  subagentRunner?: ISubagentRunner;
}

/**
 * Cria a implementação da porta IMcpServersFactory para cada chatId
 * (read_inbox, send_message, list_stickers, send_sticker, cronjob).
 * Reutilizável para testes ou outros pontos de entrada.
 */
export function createMcpServersFactory(deps: McpServersFactoryDeps): IMcpServersFactory {
  const { inbox, messaging, stickerService, taskIndex, cronRunner, subagentRunner } = deps;

  const getForChat = (chatId: string): McpServersResult => {
    const sentViaMcpRef = { current: false };
    const sentStickerRef: { current: StickerEntry | null } = { current: null };
    const sendToChat = (text: string) => messaging.sendText(chatId, text);
    const sendStickerToChat =
      typeof messaging.sendSticker === 'function'
        ? async (stickerId: string) => {
            const path = await stickerService.getStickerPath(stickerId);
            if (!path) throw new Error('Figurinha não encontrada.');
            await messaging.sendSticker!(chatId, path);
          }
        : undefined;

    return {
      mcpServers: {
        inbox: createInboxMcpServer({
          inbox,
          sendToChat,
          sentViaMcpRef,
          sentStickerRef,
          stickerService,
          sendStickerToChat,
        }),
        cronjob: createCronjobMcpServer({
          taskIndex,
          cronRunner,
          chatId,
          subagentRunner,
          sendToChat,
        }),
      },
      sentViaMcpRef,
      sentStickerRef,
    };
  };

  return { getForChat };
}
