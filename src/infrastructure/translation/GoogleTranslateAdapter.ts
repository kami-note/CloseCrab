import type { ITranslationService } from '../../domain/ports/ITranslationService.js';

export interface GoogleTranslateAdapterOptions {
  apiKey: string;
}

interface GoogleTranslateV2Response {
  data?: {
    translations?: Array<{ translatedText?: string }>;
  };
  error?: { message?: string };
}

/**
 * Adapter para Google Cloud Translation API v2 (REST com API key).
 * Se apiKey estiver vazia, translate() retorna o texto original (fallback).
 */
export class GoogleTranslateAdapter implements ITranslationService {
  private readonly apiKey: string;
  private static readonly BASE = 'https://translation.googleapis.com/language/translate/v2';

  constructor(options: GoogleTranslateAdapterOptions) {
    this.apiKey = options.apiKey?.trim() ?? '';
  }

  async translate(text: string, fromLang: string, toLang: string): Promise<string> {
    if (!this.apiKey || !text?.trim()) return text;
    try {
      const url = new URL(GoogleTranslateAdapter.BASE);
      url.searchParams.set('key', this.apiKey);
      url.searchParams.set('source', fromLang);
      url.searchParams.set('target', toLang);
      url.searchParams.set('q', text.trim());
      const res = await fetch(url.toString(), { method: 'GET' });
      const json = (await res.json()) as GoogleTranslateV2Response;
      if (json.error) return text;
      const translated = json.data?.translations?.[0]?.translatedText;
      return typeof translated === 'string' ? translated : text;
    } catch {
      return text;
    }
  }
}
