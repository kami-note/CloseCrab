import path from 'path';
import { query } from '@qwen-code/sdk';
import type { IAssistantService, QueryOptions } from '../../domain/ports/IAssistantService.js';
import type { QueryResult, QueryResultChunk } from '../../domain/entities/QueryResult.js';

type ContentBlock = { type: string; text?: string; thinking?: string; [key: string]: unknown };

/** PATH com dir do Node no início (fixa spawn "node" ENOENT com nvm). */
function getEnvWithPath(): Record<string, string> {
  const nodeDir = path.dirname(process.execPath);
  const base = process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
  return { PATH: `${nodeDir}:${base}` };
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
export class QwenAssistantAdapter implements IAssistantService {
  constructor(private readonly defaultOptions: QueryOptions = {}) {}

  async isAvailable(): Promise<boolean> {
    const opts = { ...this.defaultOptions, maxSessionTurns: 1, env: getEnvWithPath() } as any;
    try {
      const result = query({
        prompt: 'ok',
        options: opts,
      });
      for await (const _ of result) {
        break;
      }
      return true;
    } catch (err) {
      const error = err as any;
      if (error.code === 'ENOENT') {
        const currentCwd = this.defaultOptions.cwd ?? process.cwd();
        console.error(`[QwenAdapter] Erro ao disparar CLI (ENOENT). ExecPath: ${process.execPath}, CWD: ${currentCwd}`);
        
        // Tenta usar o "qwen" global como último recurso se o bundle falhar
        try {
          const fallbackOpts = { ...opts, pathToQwenExecutable: 'qwen' };
          const fallbackResult = query({ prompt: 'ok', options: fallbackOpts as any });
          for await (const _ of fallbackResult) { break; }
          console.log('[QwenAdapter] Usando "qwen" global como fallback.');
          (this.defaultOptions as any).pathToQwenExecutable = 'qwen';
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }

  async query(prompt: string, options?: QueryOptions): Promise<QueryResult> {
    const merged = { ...this.defaultOptions, ...options };

    const sdkOptions: Record<string, unknown> = {
      cwd: merged.cwd ?? process.cwd(),
      model: merged.model,
      maxSessionTurns: merged.maxSessionTurns,
    };
    if (merged.mcpServers) sdkOptions.mcpServers = merged.mcpServers;
    if (merged.coreTools) sdkOptions.coreTools = merged.coreTools;
    if (merged.excludeTools) sdkOptions.excludeTools = merged.excludeTools;
    if (merged.permissionMode) sdkOptions.permissionMode = merged.permissionMode;
    if (merged.abortController) sdkOptions.abortController = merged.abortController;
    sdkOptions.env = getEnvWithPath();

    const stream = query({
      prompt,
      options: sdkOptions as Parameters<typeof query>[0]['options'],
    });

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
}
