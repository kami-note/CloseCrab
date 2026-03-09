import type { IEmbeddingService } from '../../domain/ports/IEmbeddingService.js';

export interface OllamaEmbeddingAdapterOptions {
  baseUrl?: string;
  model: string;
}

/**
 * Adapter Ollama para IEmbeddingService.
 * Utiliza o endpoint /api/embeddings do Ollama rodando localmente.
 */
export class OllamaEmbeddingAdapter implements IEmbeddingService {
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(options: OllamaEmbeddingAdapterOptions) {
    this.baseUrl = options.baseUrl?.replace(/\/$/, '') ?? 'http://localhost:11434';
    this.model = options.model;
  }

  async embed(text: string): Promise<number[]> {
    if (!text?.trim()) return [];

    try {
      const response = await fetch(`${this.baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          prompt: text.trim(),
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[OllamaEmbedding] Erro na resposta (${response.status}): ${errorText}`);
        return [];
      }

      const data = (await response.json()) as { embedding: number[] };
      
      if (data && Array.isArray(data.embedding)) {
        return [...data.embedding];
      }

      return [];
    } catch (error) {
      console.error('[OllamaEmbedding] Erro ao buscar embedding:', error);
      return [];
    }
  }
}
