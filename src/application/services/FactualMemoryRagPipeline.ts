import type { FactualMemoryEntry } from '../../domain/entities/FactualMemoryEntry.js';
import type { IFactualMemoryRepository } from '../../domain/ports/IFactualMemoryRepository.js';
import type { IEmbeddingService } from '../../domain/ports/IEmbeddingService.js';
import type { ITranslationService } from '../../domain/ports/ITranslationService.js';

export interface FactualMemoryRagConfig {
  translationEnabled: boolean;
  embeddingTopK: number;
}

/**
 * Pipeline RAG para memória factual: traduz mensagem → embed → searchByVector.
 * Retorna fatos em PT-BR para injetar no prompt. Fallback: null (caller usa "últimos N").
 */
export class FactualMemoryRagPipeline {
  constructor(
    private readonly repo: IFactualMemoryRepository,
    private readonly translation: ITranslationService | undefined,
    private readonly embedding: IEmbeddingService | undefined,
    private readonly config: FactualMemoryRagConfig
  ) {}

  /**
   * Dado chatId e mensagem do usuário em PT-BR, retorna fatos relevantes (por similaridade)
   * ou null se RAG não estiver disponível / falhar (caller usa últimos N).
   */
  async getFactsForPrompt(chatId: string, userMessagePtBr: string): Promise<FactualMemoryEntry[] | null> {
    if (!this.embedding || !userMessagePtBr?.trim()) return null;
    try {
      let textToEmbed = userMessagePtBr.trim();
      if (this.config.translationEnabled && this.translation) {
        textToEmbed = await this.translation.translate(textToEmbed, 'pt', 'en');
      }
      const vector = await this.embedding.embed(textToEmbed);
      if (vector.length === 0) return null;
      const entries = await this.repo.searchByVector(chatId, vector, this.config.embeddingTopK);
      return entries.length > 0 ? entries : null;
    } catch {
      return null;
    }
  }

  /**
   * Para save_fact: traduz fato (PT-BR → EN) e gera embedding. Retorna objeto para repo.add().
   * Se tradução/embedding não disponíveis ou falharem, retorna { fact, category } sem embedding.
   */
  async enrichFactForSave(fact: string, category?: string): Promise<{
    fact: string;
    category?: string;
    embedding?: number[];
  }> {
    const out: { fact: string; category?: string; embedding?: number[] } = {
      fact: fact.trim(),
      ...(category?.trim() ? { category: category.trim() } : {}),
    };
    if (!this.embedding) return out;
    try {
      let textToEmbed = out.fact;
      if (this.config.translationEnabled && this.translation) {
        textToEmbed = await this.translation.translate(out.fact, 'pt', 'en');
      }
      const vector = await this.embedding.embed(textToEmbed);
      if (vector.length > 0) out.embedding = vector;
    } catch {
      /* falha de tradução/embedding: persiste fato sem embedding */
    }
    return out;
  }
}
