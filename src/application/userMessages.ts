/**
 * Mensagens exibidas ao usuário no fluxo compartilhado (Telegram e WhatsApp).
 * Centraliza o copy para manter tom consistente e facilitar revisão ou i18n no futuro.
 *
 * Padrões:
 * - Validação: frase direta, sem prefixo "Erro:" (orientação, não falha técnica).
 * - Falhas do assistente/timeout: prefixo "Erro: " + mensagem curta e amigável.
 */
export const UserMessages = {
  /** Telegram: usuário não está na lista nem autorizado (não usar no WhatsApp). */
  validationPrivateUse:
    'Este bot é de uso privado. Se você deseja solicitar acesso, use o comando /register.',

  /** Mensagem vazia ou só espaços. */
  validationEmptyText: 'Envie uma mensagem de texto para eu processar.',

  /** Timeout da consulta ao assistente. */
  errorTimeout: 'A consulta demorou muito e foi cancelada. Tente de novo.',

  /** Falha genérica ao consultar o assistente. */
  errorAssistantGeneric: 'Erro ao consultar o assistente.',
} as const;

/** Monta mensagem de erro exibida ao usuário (prefixo "Erro: "). */
export function formatError(message: string): string {
  return `Erro: ${message}`;
}
