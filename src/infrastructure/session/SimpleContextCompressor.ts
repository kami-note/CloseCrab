import type { IContextCompressor } from '../../domain/ports/IContextCompressor.js';
import type {
  ContextCompressionOptions,
  PreparedContext,
} from '../../domain/ports/IContextCompressor.js';
import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';

const DEFAULT_MAX_CHARS_PER_OLD_TURN = 120;

/**
 * Compactação previsível: mantém os últimos keepLastFull turnos completos;
 * turnos mais antigos são truncados por mensagem e reunidos em um bloco de resumo,
 * sem eliminar informação de forma arbitrária (apenas limitando tamanho por turno).
 */
export class SimpleContextCompressor implements IContextCompressor {
  prepareContext(turns: ConversationTurn[], options: ContextCompressionOptions): PreparedContext {
    const { keepLastFull, maxCharsPerOldTurn = DEFAULT_MAX_CHARS_PER_OLD_TURN } = options;
    if (turns.length <= keepLastFull) {
      return { summaryBlock: '', recentTurns: turns };
    }
    const split = turns.length - keepLastFull;
    const oldTurns = turns.slice(0, split);
    const recentTurns = turns.slice(split);

    const lines = oldTurns.map((t) => {
      const who = t.role === 'user' ? 'Usuário' : 'Assistente';
      const content =
        t.content.length <= maxCharsPerOldTurn
          ? t.content
          : t.content.slice(0, maxCharsPerOldTurn) + '…';
      return `${who}: ${content}`;
    });
    const summaryBlock =
      `Conversa anterior (${oldTurns.length} trocas; resumo truncado para economizar contexto):\n${lines.join('\n')}\n\n---\n\n`;

    return { summaryBlock, recentTurns };
  }
}
