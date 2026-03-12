/**
 * Single audit log record: who did what, when, and optional context.
 * Used for full audit trail of all mutations and sensitive actions.
 */
export interface AuditEntry {
  /** ISO timestamp when the action occurred */
  timestamp: string;
  /** Action identifier (e.g. user.save, session.append, factual_memory.add, config.env_update) */
  action: string;
  /** Resource type (e.g. user, conversation_session, factual_memory, task, config) */
  resource: string;
  /** Identifier of the affected resource (e.g. userId, chatId, taskId). May be empty for global actions */
  resourceId: string;
  /** Actor: chatId or "system" or "mcp" when triggered by MCP tool */
  actor: string;
  /** Optional structured details (never log secrets; use keys only for env vars) */
  details?: Record<string, unknown>;
}
