import type { FactualMemoryEntry } from '../entities/FactualMemoryEntry.js';

/**
 * Porta do repositório de memória factual por chat.
 * Usado para persistir fatos que a IA registra (preferências, dados mencionados)
 * e injetá-los no contexto sem depender só do histórico de turnos.
 */
export interface IFactualMemoryRepository {
  /**
   * Retorna todas as entradas de memória factual do chat (ordem: mais antiga primeiro).
   */
  getForChat(chatId: string): Promise<FactualMemoryEntry[]>;

  /**
   * Adiciona uma entrada de memória factual. O id pode ser gerado pelo repositório.
   * Aceita entry com embedding opcional (para RAG por similaridade).
   */
  add(chatId: string, entry: Omit<FactualMemoryEntry, 'id' | 'createdAt'>): Promise<FactualMemoryEntry>;

  /**
   * Busca fatos do chat por similaridade ao vetor (cosine). Retorna só entradas que têm embedding
   * com a mesma dimensão do vector. Ordenado por score decrescente, até limit itens.
   * Comportamento com vector vazio ou limit <= 0: retorna [].
   */
  searchByVector(chatId: string, vector: number[], limit: number): Promise<FactualMemoryEntry[]>;

  /**
   * Remove uma entrada pelo id (opcional; útil para correção ou limpeza).
   */
  remove(chatId: string, entryId: string): Promise<boolean>;
}
