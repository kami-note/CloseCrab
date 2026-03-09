import type { SubagentDefinition, SubagentRegistry, SubagentRunnerDeps } from '../../domain/entities/SubagentDefinition.js';
import type { IAssistantService, QueryOptions } from '../../domain/ports/IAssistantService.js';
import type {
  ISubagentRunner,
  SubagentBackgroundOptions,
  SubagentRunOptions,
  SubagentRunResult,
} from '../../domain/ports/ISubagentRunner.js';
import type { QueryResultChunk } from '../../domain/entities/QueryResult.js';
import type { ITaskIndexRepository } from '../../domain/ports/ITaskIndexRepository.js';
import type { CronRunnerService } from '../tasks/CronRunnerService.js';
import type { IMessagingClient } from '../../domain/ports/IMessagingClient.js';
import type { IConversationSessionRepository } from '../../domain/ports/IConversationSessionRepository.js';
import { createReportToMainMcpServer, REPORT_TO_MAIN_INSTRUCTION } from '../mcp/ReportToMainMcpServer.js';
import { DEFAULT_MAX_TURNS_BACKGROUND, DEFAULT_MAX_TURNS_SYNC } from './subagentRegistry.js';

const UNKNOWN_SUBAGENT_MSG = (id: string) => `Subagente desconhecido: ${id}`;
const TASK_PROMPT_PREFIX = '\n\nTarefa:\n';

function getErrorFromThrown(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'error' in err && typeof (err as { error: unknown }).error === 'string') {
    return (err as { error: string }).error;
  }
  return err instanceof Error ? err.message : String(err);
}

function buildQueryOptions(
  def: SubagentDefinition,
  mcpServers: QueryOptions['mcpServers'],
  maxSessionTurns: number,
  abortController?: AbortController
): QueryOptions {
  return {
    mcpServers,
    maxSessionTurns,
    ...(def.queryOptions?.coreTools && { coreTools: def.queryOptions.coreTools }),
    ...(def.queryOptions?.excludeTools && { excludeTools: def.queryOptions.excludeTools }),
    ...(def.queryOptions?.permissionMode && { permissionMode: def.queryOptions.permissionMode }),
    ...(abortController && { abortController }),
  };
}

type ConsumeOutcome = { timedOut?: true; error?: string };

/** Consome o stream com timeout. Se abortController for passado, chama abort() no timeout para interromper a query no SDK. */
async function consumeWithTimeout(
  chunks: AsyncIterable<QueryResultChunk>,
  timeoutMs: number,
  onChunk: (chunk: QueryResultChunk) => void,
  abortController?: AbortController
): Promise<ConsumeOutcome> {
  const consume = async (): Promise<ConsumeOutcome> => {
    for await (const chunk of chunks) {
      onChunk(chunk);
      if (chunk.type === 'error') return { error: chunk.error };
    }
    return {};
  };
  const timeout = new Promise<ConsumeOutcome>((_, reject) =>
    setTimeout(() => {
      abortController?.abort();
      reject(new Error('SUBMODEL_TIMEOUT'));
    }, timeoutMs)
  );
  try {
    return await Promise.race([consume(), timeout]);
  } catch (err) {
    if (err instanceof Error && err.message === 'SUBMODEL_TIMEOUT') return { timedOut: true };
    if (typeof err === 'object' && err !== null && 'error' in err) return { error: getErrorFromThrown(err) };
    throw err;
  }
}

/**
 * Executa subagentes usando definições do registry. Cada subagente tem system prompt e tools focados.
 */
export class SubagentRunner implements ISubagentRunner {
  private readonly assistant: IAssistantService;
  private readonly registry: SubagentRegistry;
  private readonly taskIndex: ITaskIndexRepository;
  private readonly cronRunner: CronRunnerService;
  private readonly messaging: IMessagingClient;
  private readonly session: IConversationSessionRepository;
  private readonly defaultTimeoutMs: number;

  constructor(deps: SubagentRunnerDeps) {
    this.assistant = deps.assistant;
    this.registry = deps.registry;
    this.taskIndex = deps.taskIndex;
    this.cronRunner = deps.cronRunner;
    this.messaging = deps.messaging;
    this.session = deps.session;
    this.defaultTimeoutMs = deps.defaultTimeoutMs ?? 0;
  }

  async run(subagentId: string, prompt: string, options?: SubagentRunOptions): Promise<SubagentRunResult> {
    const def = this.registry.get(subagentId);
    if (!def) return { text: '', error: UNKNOWN_SUBAGENT_MSG(subagentId) };

    const depth = options?.depth ?? 1;
    const chatId = options?.chatId ?? 'unknown';
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const fullPrompt = `${def.systemPrompt}${TASK_PROMPT_PREFIX}${prompt}`;
    const reportRef = { current: '' };
    const getDeps = () => this.getDeps();
    const additionalMcp = def.mcpServersFactory?.({ reportRef, depth, chatId, getDeps }) ?? {};
    const mcpServers = Object.keys(additionalMcp).length > 0 ? additionalMcp : undefined;
    const abortController = timeoutMs > 0 ? new AbortController() : undefined;
    const queryOpts = buildQueryOptions(def, mcpServers, def.maxSessionTurns ?? DEFAULT_MAX_TURNS_SYNC, abortController);

    try {
      const result = await this.assistant.query(fullPrompt, queryOpts);

      let text = '';
      const onChunk = (chunk: QueryResultChunk) => {
        if (chunk.type === 'assistant') text += chunk.content;
      };

      if (timeoutMs > 0) {
        const outcome = await consumeWithTimeout(result.chunks, timeoutMs, onChunk, abortController);
        if (outcome.error) return { text: '', error: outcome.error };
        if (outcome.timedOut) return { text: text.trim(), timedOut: true };
      } else {
        for await (const chunk of result.chunks) {
          onChunk(chunk);
          if (chunk.type === 'error') return { text: '', error: chunk.error };
        }
      }

      return { text: text.trim() };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { text: '', error };
    }
  }

  runInBackground(subagentId: string, prompt: string, options: SubagentBackgroundOptions): void {
    const def = this.registry.get(subagentId);
    if (!def) {
      options.onComplete('', UNKNOWN_SUBAGENT_MSG(subagentId)).catch((e) =>
        console.error('SubagentRunner onComplete (subagente desconhecido):', e)
      );
      return;
    }

    const { timeoutMs = 0, onComplete, abortController, depth = 1, chatId = 'unknown' } = options;
    const reportRef: { current: string } = { current: '' };
    const getDeps = () => this.getDeps();
    const fullPrompt = `${def.systemPrompt}${REPORT_TO_MAIN_INSTRUCTION}${TASK_PROMPT_PREFIX}${prompt}`;
    const additionalMcp = def.mcpServersFactory?.({ reportRef, depth, chatId, getDeps }) ?? {};
    const mcpServers = { ...additionalMcp, report_to_main: createReportToMainMcpServer(reportRef) };
    const queryOpts = buildQueryOptions(def, mcpServers, def.maxSessionTurns ?? DEFAULT_MAX_TURNS_BACKGROUND, abortController);

    const run = async () => {
      try {
        const result = await this.assistant.query(fullPrompt, queryOpts);

        const onChunk = (chunk: QueryResultChunk) => {
          if (chunk.type === 'error') throw { error: chunk.error };
        };

        if (timeoutMs > 0) {
          const outcome = await consumeWithTimeout(result.chunks, timeoutMs, onChunk, abortController);
          if (outcome.error) {
            await onComplete('', outcome.error);
            return;
          }
          if (outcome.timedOut) {
            await onComplete(reportRef.current || '(timeout sem report)', 'timeout');
            return;
          }
        } else {
          for await (const chunk of result.chunks) {
            onChunk(chunk);
          }
        }

        await onComplete(reportRef.current || '(subagente concluiu sem report)');
      } catch (err) {
        const errPayload = getErrorFromThrown(err);
        onComplete('', errPayload).catch((e) => console.error('SubagentRunner onComplete error:', e));
      }
    };

    void run().catch((e) => {
      onComplete('', getErrorFromThrown(e)).catch((e2) => console.error('SubagentRunner onComplete (run failed):', e2));
    });
  }

  /** Getters para as dependências (usados pelas factories no registry se necessário) */
  public getDeps(): SubagentRunnerDeps & { subagentRunner: ISubagentRunner } {
    return {
      assistant: this.assistant,
      registry: this.registry,
      taskIndex: this.taskIndex,
      cronRunner: this.cronRunner,
      messaging: this.messaging,
      session: this.session,
      defaultTimeoutMs: this.defaultTimeoutMs,
      subagentRunner: this,
    };
  }
}
