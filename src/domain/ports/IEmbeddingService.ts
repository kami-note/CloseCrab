/**
 * Porta do serviço de embedding de texto.
 * Recebe texto (preferencialmente em inglês) e retorna vetor numérico para busca por similaridade.
 */
export interface IEmbeddingService {
  embed(text: string): Promise<number[]>;
}
