import OpenAI from 'openai';
import type { IEmbeddingService } from '../../domain/ports/IEmbeddingService.js';

export interface OpenAiEmbeddingAdapterOptions {
  apiKey: string;
  model?: string;
  dimensions?: number;
}

/**
 * Adapter OpenAI para IEmbeddingService (ex.: text-embedding-3-small).
 * Se apiKey estiver vazia, embed() retorna [] (fallback para desativar RAG).
 */
export class OpenAiEmbeddingAdapter implements IEmbeddingService {
  private readonly client: OpenAI | null;
  private readonly model: string;
  private readonly dimensions: number | undefined;

  constructor(options: OpenAiEmbeddingAdapterOptions) {
    const key = options.apiKey?.trim();
    this.client = key ? new OpenAI({ apiKey: key }) : null;
    this.model = options.model ?? 'text-embedding-3-small';
    this.dimensions = options.dimensions;
  }

  async embed(text: string): Promise<number[]> {
    if (!this.client || !text?.trim()) return [];
    try {
      const params: Parameters<OpenAI['embeddings']['create']>[0] = {
        model: this.model,
        input: text.trim(),
      };
      if (this.dimensions != null) (params as { dimensions: number }).dimensions = this.dimensions;
      const resp = await this.client.embeddings.create(params);
      const vec = resp.data?.[0]?.embedding;
      return Array.isArray(vec) ? [...vec] : [];
    } catch {
      return [];
    }
  }
}
