/**
 * Opções para execução de um subagente (modo síncrono).
 */
export interface SubagentRunOptions {
  /** Timeout em ms. 0 = sem timeout. */
  timeoutMs?: number;
  /** Profundidade da delegação (0=main, 1=primeiro subagente, etc). */
  depth?: number;
  /** ID do chat associado. */
  chatId?: string;
}

/**
 * Resultado da execução de um subagente.
 */
export interface SubagentRunResult {
  /** Resposta em texto do subagente. */
  text: string;
  /** Se terminou por timeout. */
  timedOut?: boolean;
  /** Erro se a execução falhou. */
  error?: string;
}

/**
 * Opções para execução em background.
 * O subagente tem acesso à ferramenta report_to_main para escolher o que o main/user deve saber.
 */
export interface SubagentBackgroundOptions {
  /** Timeout em ms. 0 = sem timeout. */
  timeoutMs?: number;
  /** Chamado quando o subagente termina, com o texto reportado via report_to_main (ou vazio). */
  onComplete: (report: string, error?: string) => Promise<void>;
  /** Se fornecido, cancel_task pode chamar abort() para interromper a query do subagente. */
  abortController?: AbortController;
  /** Profundidade da delegação (0=main, 1=primeiro subagente, etc). */
  depth?: number;
  /** ID do chat associado. */
  chatId?: string;
}

/**
 * Porta para executar subagentes especializados.
 * O runner usa definições do registry (SubagentDefinition) com prompt e contexto focados.
 * Em modo background, o subagente recebe MCP com report_to_main para controlar o que reportar.
 */
export interface ISubagentRunner {
  /**
   * Executa um subagente pelo id (ex.: pesquisador, resumidor).
   * Retorna o texto de resposta ou erro (modo síncrono).
   */
  run(subagentId: string, prompt: string, options?: SubagentRunOptions): Promise<SubagentRunResult>;

  /**
   * Executa um subagente em background. Retorna imediatamente.
   * onComplete é chamado quando terminar, com o último report (ou erro).
   */
  runInBackground(
    subagentId: string,
    prompt: string,
    options: SubagentBackgroundOptions
  ): void;
}
