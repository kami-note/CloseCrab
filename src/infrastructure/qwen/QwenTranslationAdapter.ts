import type { ITranslationService } from '../../domain/ports/ITranslationService.js';
import type { IAssistantService } from '../../domain/ports/IAssistantService.js';

/**
 * Adapter que utiliza o assistente (Qwen) para realizar traduções.
 * Útil para evitar dependência de APIs externas de tradução (como Google Translate).
 */
export class QwenTranslationAdapter implements ITranslationService {
  constructor(private readonly assistant: IAssistantService) {}

  async translate(text: string, fromLang: string, toLang: string): Promise<string> {
    if (!text?.trim()) return '';

    // Mapeamento simples de códigos de linguagem para nomes (opcional, mas ajuda o modelo)
    const from = fromLang.toUpperCase() === 'PT' ? 'Portuguese (Brazil)' : fromLang;
    const to = toLang.toUpperCase() === 'EN' ? 'English' : toLang;

    const prompt = `Translate the following text from ${from} to ${to}. 
Return ONLY the translated text, without any explanations, quotes, or additional comments.

Text to translate:
${text}`;

    try {
      const result = await this.assistant.query(prompt, {
        maxSessionTurns: 1, // Não precisa de histórico para tradução simples
      });

      let translatedText = '';
      for await (const chunk of result.chunks) {
        if (chunk.type === 'assistant' && chunk.content) {
          translatedText += chunk.content;
        }
        if (chunk.type === 'error') {
          console.error('[QwenTranslation] Erro na query do assistente:', chunk.error);
          return text; // Fallback para o texto original em caso de erro
        }
      }

      const finalResult = translatedText.trim();
      return finalResult || text;
    } catch (error) {
      console.error('[QwenTranslation] Erro ao traduzir:', error);
      return text; // Fallback para o texto original
    }
  }
}
