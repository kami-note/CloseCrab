import { appendFile, mkdir } from 'fs/promises';
import { join } from 'path';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';
import type { AuditEntry } from '../../domain/entities/AuditEntry.js';

/**
 * Append-only audit log: one JSON object per line (JSONL).
 * Ensures single-writer by chaining writes. Never throws; logs errors to console.
 */
export class FileAuditLogger implements IAuditLogger {
  private readonly filePath: string;
  private readonly dir: string;
  private initialized = false;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dir: string = './data/audit') {
    this.dir = dir;
    this.filePath = join(this.dir, 'audit.jsonl');
  }

  private async ensureDir(): Promise<void> {
    if (this.initialized) return;
    await mkdir(this.dir, { recursive: true });
    this.initialized = true;
  }

  async log(entry: Omit<AuditEntry, 'timestamp'>): Promise<void> {
    const full: AuditEntry = {
      ...entry,
      timestamp: new Date().toISOString(),
    };
    const line = JSON.stringify(full) + '\n';

    const current = this.writeQueue
      .then(async () => {
        await this.ensureDir();
        await appendFile(this.filePath, line, 'utf-8');
      })
      .catch((err) => {
        console.error('[FileAuditLogger] Failed to write audit entry:', err);
      });

    this.writeQueue = current;
    await current;
  }
}
