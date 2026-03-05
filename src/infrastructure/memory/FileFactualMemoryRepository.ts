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

  async getForChat(chatId: string): Promise<FactualMemoryEntry[]> {
    return this.readEntries(chatId);
  }

  async add(
    chatId: string,
    entry: Omit<FactualMemoryEntry, 'id' | 'createdAt'>
  ): Promise<FactualMemoryEntry> {
    const list = await this.readEntries(chatId);
    const now = Date.now();
    const newEntry: FactualMemoryEntry = {
      id: randomUUID(),
      fact: entry.fact,
      category: entry.category,
      createdAt: now,
    };
    list.push(newEntry);
    await this.writeEntries(chatId, list);
    return newEntry;
  }

  async remove(chatId: string, entryId: string): Promise<boolean> {
    const list = await this.readEntries(chatId);
    const idx = list.findIndex((e) => e.id === entryId);
    if (idx === -1) return false;
    list.splice(idx, 1);
    await this.writeEntries(chatId, list);
    return true;
  }
}
