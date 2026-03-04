import { query } from '@qwen-code/sdk';
import type { IAssistantService, QueryOptions } from '../../domain/ports/IAssistantService.js';
import type { QueryResult, QueryResultChunk } from '../../domain/entities/QueryResult.js';

type ContentBlock = { type: string; text?: string; thinking?: string; [key: string]: unknown };

function contentToText(content: string | ContentBlock[] | undefined): string {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  return content
    .map((b) => {
      if (b.type === 'text' && typeof b.text === 'string') return b.text;
      if (b.type === 'thinking' && typeof b.thinking === 'string') return b.thinking;
      return '';
    })
    .join('');
}

/**
 * Adaptador do Qwen CLI SDK para a porta IAssistantService.
 * A partir do SDK 0.1.1 o CLI vem embutido; caso contrário, instale: npm install -g @qwen-code/qwen-code
 */
export class QwenAssistantAdapter implements IAssistantService {
  constructor(private readonly defaultOptions: QueryOptions = {}) {}

  async isAvailable(): Promise<boolean> {
    try {
      const result = query({
        prompt: 'ok',
        options: { ...this.defaultOptions, maxSessionTurns: 1 },
      });
      for await (const _ of result) {
        break;
      }
      return true;
    } catch {
      return false;
    }
  }

  async query(prompt: string, options?: QueryOptions): Promise<QueryResult> {
    const merged = { ...this.defaultOptions, ...options };

    const stream = query({
      prompt,
      options: {
        cwd: merged.cwd ?? process.cwd(),
        model: merged.model,
        maxSessionTurns: merged.maxSessionTurns,
      },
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
