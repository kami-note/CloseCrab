import type { ConversationTurn } from '../entities/ConversationTurn.js';

/**
 * Opções para compactação de contexto.
 * Previsível: últimos keepLastFull turnos nunca são compactados nem eliminados.
 */
export interface ContextCompressionOptions {
  /** Número de turnos (user+assistant) a manter completos no final. Nunca compactar nem eliminar. */
  keepLastFull: number;
  /** Comprimento máximo por turno antigo no bloco resumido (evita explosão de tokens). */
  maxCharsPerOldTurn?: number;
}

/**
 * Resultado da preparação de contexto: bloco opcional de resumo + turnos recentes completos.
 */
export interface PreparedContext {
  /** Bloco de texto com resumo/compactação dos turnos antigos (vazio se não houver o que compactar). */
  summaryBlock: string;
  /** Turnos recentes a incluir no prompt (sempre os últimos keepLastFull, completos). */
  recentTurns: ConversationTurn[];
}

/**
 * Porta do compressor de contexto: reduz o tamanho do histórico mantendo
 * os últimos N turnos intactos e compactando o restante de forma previsível,
 * sem eliminar informação crítica para o decorrer da conversa.
 */
export interface IContextCompressor {
  /**
   * Prepara o contexto: turnos antigos viram summaryBlock; últimos keepLastFull viram recentTurns.
   */
  prepareContext(turns: ConversationTurn[], options: ContextCompressionOptions): PreparedContext;
}
