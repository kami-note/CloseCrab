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
   */
  add(chatId: string, entry: Omit<FactualMemoryEntry, 'id' | 'createdAt'>): Promise<FactualMemoryEntry>;

  /**
   * Remove uma entrada pelo id (opcional; útil para correção ou limpeza).
   */
  remove(chatId: string, entryId: string): Promise<boolean>;
}
