import type { QueryOptions } from '../ports/IAssistantService.js';
import type { IAssistantService } from '../ports/IAssistantService.js';
import type { ITaskIndexRepository } from '../ports/ITaskIndexRepository.js';
import type { CronRunnerService } from '../../infrastructure/tasks/CronRunnerService.js';
import type { IMessagingClient } from '../ports/IMessagingClient.js';
import type { IConversationSessionRepository } from '../ports/IConversationSessionRepository.js';
import type { ISubagentRunner } from '../ports/ISubagentRunner.js';

export interface SubagentRunnerDeps {
  assistant: IAssistantService;
  registry: SubagentRegistry;
  taskIndex: ITaskIndexRepository;
  cronRunner: CronRunnerService;
  messaging: IMessagingClient;
  session: IConversationSessionRepository;
  defaultTimeoutMs?: number;
}

/** Contexto para criar MCP servers específicos de um subagente. O runner passa à factory ao executar. */
export interface SubagentMcpContext {
  reportRef: { current: string };
  /** Profundidade da delegação deste subagente (1, 2, etc). */
  depth: number;
  /** ID do chat associado. */
  chatId: string;
  /** Permite acessar dependências do runner para criar ferramentas complexas (como spawn_subagent). */
  getDeps: () => SubagentRunnerDeps & { subagentRunner: ISubagentRunner };
}

/** Opções de query do subagente: tools nativas do Qwen (coreTools/excludeTools) e permissionMode. */
export interface SubagentQueryOptions {
  coreTools?: string[];
  excludeTools?: string[];
  permissionMode?: QueryOptions['permissionMode'];
}

/** Definição de um subagente: id, prompt, quando usar, tools (queryOptions + mcpServersFactory). */
export interface SubagentDefinition {
  id: string;
  name: string;
  whenToUse: string;
  systemPrompt: string;
  maxSessionTurns?: number;
  queryOptions?: SubagentQueryOptions;
  mcpServersFactory?: (ctx: SubagentMcpContext) => Record<string, unknown>;
  toolsDescription?: string;
}

export type SubagentRegistry = ReadonlyMap<string, SubagentDefinition>;
