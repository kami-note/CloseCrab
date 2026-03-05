import type { QueryOptions } from '../ports/IAssistantService.js';

/** Contexto para criar MCP servers específicos de um subagente. O runner passa à factory ao executar. */
export interface SubagentMcpContext {
  reportRef: { current: string };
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
