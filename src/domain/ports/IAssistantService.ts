import type { QueryResult } from '../entities/QueryResult.js';

/**
 * Porta (interface) do serviço de assistente.
 * A implementação concreta pode usar Qwen CLI SDK ou outro provedor.
 */
export interface IAssistantService {
  /**
   * Envia um prompt e retorna um stream de respostas.
   */
  query(prompt: string, options?: QueryOptions): Promise<QueryResult>;

  /**
   * Verifica se o assistente está disponível (ex.: Qwen instalado e autenticado).
   */
  isAvailable(): Promise<boolean>;
}

export interface QueryOptions {
  cwd?: string;
  model?: string;
  maxSessionTurns?: number;
  /** Servidores MCP (ex.: inbox para a IA ler mensagens). O adaptador repassa ao SDK. */
  mcpServers?: Record<string, unknown>;
  /** Tools nativas do Qwen: só estas ficam disponíveis (allowlist). */
  coreTools?: string[];
  /** Tools nativas do Qwen a excluir. */
  excludeTools?: string[];
  /** Modo de permissão: default, plan, auto-edit, yolo. */
  permissionMode?: 'default' | 'plan' | 'auto-edit' | 'yolo';
  /** Cancela a sessão ao chamar abort(); repassado ao SDK. */
  abortController?: AbortController;
  /** ID do chat associado (opcional). */
  chatId?: string;
}
