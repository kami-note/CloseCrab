import type { IAssistantService } from '../../domain/ports/IAssistantService.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';
import { QwenAssistantAdapter } from './QwenAssistantAdapter.js';

export interface QwenAssistantConfig {
  cwd?: string;
  model?: string;
  maxSessionTurns?: number;
  audit?: IAuditLogger;
}

export interface AssistantHealthInfo {
  lastAuthError?: string;
}

/**
 * Factory that creates the Qwen-based assistant and exposes health info
 * without leaking the concrete adapter type to the composition root.
 * Keeps the main system dependent only on IAssistantService.
 */
export function createQwenAssistant(options: QwenAssistantConfig = {}): {
  assistant: IAssistantService;
  getHealthInfo: () => AssistantHealthInfo;
} {
  const adapter = new QwenAssistantAdapter(
    {
      cwd: options.cwd ?? process.cwd(),
      model: options.model,
      maxSessionTurns: options.maxSessionTurns,
    },
    options.audit
  );

  return {
    assistant: adapter,
    getHealthInfo: () => ({
      lastAuthError: adapter.getLastAuthError(),
    }),
  };
}
