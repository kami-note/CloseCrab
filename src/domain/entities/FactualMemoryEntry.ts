/**
 * Entrada de memória factual por chat: fato que a IA ou o sistema registrou
 * (preferências do usuário, dados mencionados, decisões) para reutilizar no contexto
 * sem depender só do histórico bruto.
 */
export interface FactualMemoryEntry {
  /** Identificador único da entrada (para listagem/remoção). */
  readonly id: string;
  /** Texto do fato (ex.: "Usuário prefere ser chamado por Levi"). */
  readonly fact: string;
  /** Categoria opcional (ex.: "preferência", "lembrete", "dado_pessoal"). */
  readonly category?: string;
  /** Timestamp (ms) de quando foi registrado. */
  readonly createdAt: number;
  /** Vetor de embedding (opcional). Quando presente, o fato participa da busca por similaridade. */
  readonly embedding?: number[];
}
