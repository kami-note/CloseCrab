import { readFile, writeFile, mkdir } from 'fs/promises';
import { randomUUID } from 'crypto';
import { join } from 'path';
import type { IFactualMemoryRepository } from '../../domain/ports/IFactualMemoryRepository.js';
import type { FactualMemoryEntry } from '../../domain/entities/FactualMemoryEntry.js';

function safeFilename(chatId: string): string {
  return chatId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Persiste memória factual em arquivos JSON (um por chat).
 * Cada entrada tem id, fact, category opcional e createdAt.
 */
export class FileFactualMemoryRepository implements IFactualMemoryRepository {
  private readonly dir: string;
  private initialized = false;
  private readonly pendingByChat = new Map<string, Promise<any>>();

  constructor(dir: string = './data/factual-memory') {
    this.dir = dir;
  }

  private async ensureDir(): Promise<void> {
    if (this.initialized) return;
    await mkdir(this.dir, { recursive: true });
    this.initialized = true;
  }

  private filePath(chatId: string): string {
    return join(this.dir, `${safeFilename(chatId)}.json`);
  }

  private async readEntries(chatId: string): Promise<FactualMemoryEntry[]> {
    await this.ensureDir();
    const path = this.filePath(chatId);
    try {
      const raw = await readFile(path, 'utf-8');
      const parsed = JSON.parse(raw) as FactualMemoryEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeEntries(chatId: string, entries: FactualMemoryEntry[]): Promise<void> {
    await this.ensureDir();
    await writeFile(this.filePath(chatId), JSON.stringify(entries, null, 0), 'utf-8');
  }

  private async enqueue<T>(chatId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.pendingByChat.get(chatId);
    const promise = (previous ?? Promise.resolve())
        .catch(() => {}) // Ensure we continue even if previous failed
        .then(operation);
        
    this.pendingByChat.set(chatId, promise);
    
    // Cleanup to prevent memory leaks
    promise.finally(() => {
        if (this.pendingByChat.get(chatId) === promise) {
            this.pendingByChat.delete(chatId);
        }
    });
    
    return promise;
  }

  async getForChat(chatId: string): Promise<FactualMemoryEntry[]> {
    return this.readEntries(chatId);
  }

  async add(
    chatId: string,
    entry: Omit<FactualMemoryEntry, 'id' | 'createdAt'>
  ): Promise<FactualMemoryEntry> {
    return this.enqueue(chatId, async () => {
      const list = await this.readEntries(chatId);
      const now = Date.now();
      const newEntry: FactualMemoryEntry = {
        id: randomUUID(),
        fact: entry.fact,
        category: entry.category,
        createdAt: now,
        ...(entry.embedding != null && entry.embedding.length > 0 ? { embedding: entry.embedding } : {}),
      };
      list.push(newEntry);
      await this.writeEntries(chatId, list);
      return newEntry;
    });
  }

  async searchByVector(chatId: string, vector: number[], limit: number): Promise<FactualMemoryEntry[]> {
    if (!vector?.length || limit <= 0) return [];
    const entries = await this.readEntries(chatId);
    const withEmbedding = entries.filter((e): e is FactualMemoryEntry & { embedding: number[] } =>
      Array.isArray(e.embedding) && e.embedding.length > 0 && e.embedding.length === vector.length
    );
    if (withEmbedding.length === 0) return [];
    const normQ = Math.sqrt(vector.reduce((s, x) => s + x * x, 0)) || 1;
    const scored = withEmbedding.map((e) => {
      const dot = e.embedding!.reduce((s, x, i) => s + x * vector[i], 0);
      const normE = Math.sqrt(e.embedding!.reduce((s, x) => s + x * x, 0)) || 1;
      const score = dot / (normQ * normE);
      return { entry: e, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, Math.max(0, limit)).map((s) => s.entry);
  }

  async remove(chatId: string, entryId: string): Promise<boolean> {
    return this.enqueue(chatId, async () => {
      const list = await this.readEntries(chatId);
      const idx = list.findIndex((e) => e.id === entryId);
      if (idx === -1) return false;
      list.splice(idx, 1);
      await this.writeEntries(chatId, list);
      return true;
    });
  }
}
