import type { AuditEntry } from '../entities/AuditEntry.js';

/**
 * Port for persisting audit events. All mutations and sensitive actions
 * should be logged so we have a complete trail of who did what and when.
 */
export interface IAuditLogger {
  /**
   * Appends one audit entry. Implementations must not throw; failures should be logged internally.
   */
  log(entry: Omit<AuditEntry, 'timestamp'>): Promise<void>;
}
