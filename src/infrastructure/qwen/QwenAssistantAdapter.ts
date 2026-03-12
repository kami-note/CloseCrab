import path from 'path';
import { query } from '@qwen-code/sdk';
import type { IAssistantService, QueryOptions } from '../../domain/ports/IAssistantService.js';
import type { QueryResult, QueryResultChunk } from '../../domain/entities/QueryResult.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';

const MAX_AUDIT_MESSAGE = 500;
function sanitize(err: unknown): string {
  const s = err instanceof Error ? err.message : String(err);
  return s.slice(0, MAX_AUDIT_MESSAGE);
}

type ContentBlock = { type: string; text?: string; thinking?: string; [key: string]: unknown };

/** PATH com dir do Node no início (fixa spawn "node" ENOENT com nvm). */
function getEnvWithPath(pathEnv: string): Record<string, string> {
  const nodeDir = path.dirname(process.execPath);
  return {
    PATH: `${nodeDir}:${pathEnv}`,
    // Evita spawn(process.execPath) ENOENT em alguns ambientes (ex.: server com NVM);
    // o SDK usa fork() em vez de spawn() quando FORK_MODE=1.
    FORK_MODE: '1',
  };
}

/** Converte conteúdo da IA em texto visível ao usuário. Ignora blocos "thinking" (raciocínio interno). */
function contentToText(content: string | ContentBlock[] | undefined): string {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  return content
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => (b as { text: string }).text)
    .join('');
}

/**
 * Adaptador do Qwen CLI SDK para a porta IAssistantService.
 * A partir do SDK 0.1.1 o CLI vem embutido; caso contrário, instale: npm install -g @qwen-code/qwen-code
 */
export interface QwenEnvConfig {
  getDashscopeApiKey: () => string | undefined;
  getOpenaiApiKey: () => string | undefined;
  pathEnv: string;
}

export class QwenAssistantAdapter implements IAssistantService {
  private lastAuthError?: string;

  constructor(
    private readonly defaultOptions: QueryOptions = {},
    private readonly audit?: IAuditLogger,
    private readonly envConfig?: QwenEnvConfig
  ) {}

  /** Retorna a última mensagem de erro de autenticação capturada. */
  getLastAuthError(): string | undefined {
    return this.lastAuthError;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const stream = await this.performSdkQuery('ok', { maxSessionTurns: 1 });
      // Consome o stream para garantir que executou sem erro
      for await (const _ of stream) {
        break;
      }
      return true;
    } catch (err) {
      const error = err as any;
      this.audit?.log({
        action: 'qwen.is_available_failed',
        resource: 'qwen',
        resourceId: '',
        actor: 'system',
        details: { message: sanitize(err), code: error?.code },
      }).catch(() => {});
      if (error.code === 'ENOENT') {
        const currentCwd = this.defaultOptions.cwd ?? process.cwd();
        console.error(`[QwenAdapter] Erro ao disparar CLI (ENOENT). ExecPath: ${process.execPath}, CWD: ${currentCwd}`);
      }
      return false;
    }
  }

  async query(prompt: string, options?: QueryOptions): Promise<QueryResult> {
    const stream = await this.performSdkQuery(prompt, options);

    const chunks: AsyncIterable<QueryResultChunk> = {
      [Symbol.asyncIterator]: async function* () {
        for await (const message of stream) {
          if (message.type === 'assistant') {
            const msg = message as unknown as { message?: { content?: string | ContentBlock[] } };
            yield { type: 'assistant', content: contentToText(msg.message?.content) };
          } else if (message.type === 'result') {
            const resultMsg = message as { subtype?: string; result?: unknown };
            if (resultMsg.subtype?.startsWith('error_')) {
              yield { type: 'error', error: String(resultMsg.result ?? resultMsg.subtype) };
            } else {
              yield { type: 'result', result: resultMsg.result };
            }
          }
        }
      },
    };

    return { chunks };
  }

  /**
   * Executa a query no SDK, gerenciando opções e retry de autenticação.
   */
  private async performSdkQuery(prompt: string, options?: QueryOptions): Promise<AsyncIterable<any>> {
    const mergedOptions = { ...this.defaultOptions, ...options };
    const sdkOptions = this.buildSdkOptions(mergedOptions);

    try {
      return query({
        prompt,
        options: sdkOptions as any,
      });
    } catch (err) {
      // Se falhar na chamada inicial (síncrona), tenta tratar erro de auth
      return this.handleAuthErrorAndRetry(prompt, sdkOptions, err);
    }
  }

  /**
   * Constrói o objeto de opções para o SDK.
   */
  private buildSdkOptions(merged: QueryOptions): Record<string, unknown> {
    const sdkOptions: Record<string, unknown> = {
      cwd: merged.cwd ?? process.cwd(),
      model: merged.model,
      maxSessionTurns: merged.maxSessionTurns,
      timeout: {
        controlRequest: 180000,
        mcpRequest: 120000,
        canUseTool: 120000,
      },
      stderr: (data: string) => {
        if (data.includes('auth') || data.includes('login') || data.includes('API key') || data.includes('http')) {
          this.lastAuthError = data;
          console.log(`[QwenCLI-AuthInfo] ${data.trim()}`);
        }
      },
      env: {
        ...getEnvWithPath(this.envConfig?.pathEnv ?? process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'),
        ...(this.envConfig?.getDashscopeApiKey() ? { DASHSCOPE_API_KEY: this.envConfig.getDashscopeApiKey()! } : {}),
        ...(this.envConfig?.getOpenaiApiKey() ? { OPENAI_API_KEY: this.envConfig.getOpenaiApiKey()! } : {}),
      },
    };

    if (merged.mcpServers) sdkOptions.mcpServers = merged.mcpServers;
    if (merged.coreTools) sdkOptions.coreTools = merged.coreTools;
    if (merged.excludeTools) sdkOptions.excludeTools = merged.excludeTools;
    
    // Default para 'yolo' se não especificado, permitindo uso autônomo das ferramentas
    sdkOptions.permissionMode = merged.permissionMode || 'yolo';
    
    if (merged.abortController) sdkOptions.abortController = merged.abortController;

    // Se não tiver chave na config, usa OAuth por padrão
    const hasApiKey = this.envConfig && (this.envConfig.getDashscopeApiKey() || this.envConfig.getOpenaiApiKey());
    if (!hasApiKey) {
      sdkOptions.authType = 'qwen-oauth';
    }

    return sdkOptions;
  }

  /**
   * Tenta recuperar de erros de autenticação mudando para OAuth.
   */
  private async handleAuthErrorAndRetry(prompt: string, sdkOptions: Record<string, unknown>, err: unknown): Promise<AsyncIterable<any>> {
    const error = err as any;
    const msg = error.message || '';

    if (msg.includes('auth') || msg.includes('login') || msg.includes('API key') || msg.includes('code 1')) {
      console.log('[QwenAdapter] CLI requer autenticação ou falhou. Tentando qwen-oauth...');
      try {
        const oauthOpts = { ...sdkOptions, authType: 'qwen-oauth' };
        return query({ prompt, options: oauthOpts as any });
      } catch (oauthErr: any) {
        this.lastAuthError = oauthErr.message;
        this.audit?.log({
          action: 'qwen.auth_failed',
          resource: 'qwen',
          resourceId: '',
          actor: 'system',
          details: { message: sanitize(oauthErr) },
        }).catch(() => {});
        console.error(`[QwenAdapter] Falha no login OAuth: ${oauthErr.message}`);
        throw oauthErr;
      }
    }

    this.audit?.log({
      action: 'qwen.query_failed',
      resource: 'qwen',
      resourceId: '',
      actor: 'system',
      details: { message: sanitize(err) },
    }).catch(() => {});
    throw err;
  }
}
