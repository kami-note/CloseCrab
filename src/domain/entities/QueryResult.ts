/**
 * Resultado de uma consulta ao assistente (Qwen).
 */
export type QueryResultChunk =
  | { type: 'assistant'; content: string }
  | { type: 'result'; result: unknown }
  | { type: 'error'; error: string };

export interface QueryResult {
  readonly sessionId?: string;
  readonly chunks: AsyncIterable<QueryResultChunk>;
}
