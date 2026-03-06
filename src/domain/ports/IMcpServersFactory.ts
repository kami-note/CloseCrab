import type { IMessagingClient } from './IMessagingClient.js';
import type { StickerEntry } from '../entities/StickerEntry.js';

/**
 * Resultado da fábrica de servidores MCP por chat.
 * sentViaMcpRef/sentStickerRef são mutáveis e usados pelo use case para saber
 * se a resposta já foi enviada via MCP e qual figurinha foi enviada.
 */
export interface McpServersResult {
  mcpServers: Record<string, unknown>;
  /** Indica se a resposta foi enviada via MCP (send_message). */
  sentViaMcpRef: { current: boolean };
  /** Figurinha enviada nesta resposta (para gravar no histórico). */
  sentStickerRef?: { current: StickerEntry | null };
}

/**
 * Porta para obter servidores MCP por chat.
 * Segrega a criação de MCP (inbox, cronjob, etc.) do caso de uso (DIP + ISP).
 */
export interface IMcpServersFactory {
  getForChat(chatId: string, messagingOverride?: IMessagingClient): McpServersResult;
}
