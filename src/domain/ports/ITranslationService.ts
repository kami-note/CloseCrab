/**
 * Porta do serviço de tradução de texto.
 * Usado para traduzir PT-BR → EN antes de gerar embeddings (melhor qualidade em modelos de embedding).
 */
export interface ITranslationService {
  translate(text: string, fromLang: string, toLang: string): Promise<string>;
}
