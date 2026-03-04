import { readdir, readFile, writeFile, access, mkdir } from 'fs/promises';
import { join, resolve, dirname, relative } from 'path';
import type { StickerEntry } from '../../domain/entities/StickerEntry.js';

/** Figurinha com contagem de uso (para listagem paginada). */
export interface StickerListItem extends StickerEntry {
  use_count: number;
}

export interface ListStickersResult {
  total: number;
  page: number;
  page_size: number;
  stickers: StickerListItem[];
}

const MANIFEST_FILE = 'manifest.json';

/**
 * Serviço de figurinhas: carrega pacotes (manifest.json por pasta), contagem de uso,
 * listagem paginada (mais usadas primeiro) e resolução de id para path do .webp.
 */
export class StickerService {
  private lastSavePromise: Promise<void> = Promise.resolve();

  constructor(
    private readonly stickersDir: string,
    private readonly usagePath: string
  ) {}

  private async loadManifests(): Promise<StickerEntry[]> {
    const base = resolve(this.stickersDir);
    const entries: StickerEntry[] = [];
    let dirs: string[];
    try {
      dirs = await readdir(base, { withFileTypes: true })
        .then((d) => d.filter((d) => d.isDirectory()).map((d) => d.name));
    } catch {
      return [];
    }
    for (const dir of dirs) {
      if (dir.startsWith('.')) continue;
      const manifestPath = join(base, dir, MANIFEST_FILE);
      try {
        await access(manifestPath);
      } catch {
        continue;
      }
      const raw = await readFile(manifestPath, 'utf-8');
      const list = JSON.parse(raw) as Array<{ id: string; name: string; sentiment: string }>;
      for (const s of list) {
        entries.push({ id: s.id, name: s.name ?? s.id, sentiment: s.sentiment ?? '' });
      }
    }
    return entries;
  }

  private async loadUsage(): Promise<Record<string, number>> {
    try {
      const raw = await readFile(this.usagePath, 'utf-8');
      return JSON.parse(raw) as Record<string, number>;
    } catch {
      return {};
    }
  }

  private async saveUsage(usage: Record<string, number>): Promise<void> {
    const dir = dirname(resolve(this.usagePath));
    await mkdir(dir, { recursive: true });
    await writeFile(this.usagePath, JSON.stringify(usage, null, 2), 'utf-8');
  }

  /** Lista figurinhas paginadas; as mais usadas vêm primeiro. */
  async listStickers(page: number = 1, pageSize: number = 10): Promise<ListStickersResult> {
    const all = await this.loadManifests();
    const usage = await this.loadUsage();
    const withCount: StickerListItem[] = all.map((s) => ({
      ...s,
      use_count: usage[s.id] ?? 0,
    }));
    // Ordenar: mais usadas primeiro; depois por id.
    withCount.sort((a, b) => {
      if (b.use_count !== a.use_count) return b.use_count - a.use_count;
      return a.id.localeCompare(b.id);
    });
    const total = withCount.length;
    const start = (page - 1) * pageSize;
    const stickers = withCount.slice(start, start + pageSize);
    return { total, page, page_size: pageSize, stickers };
  }

  /** Retorna id, name e sentiment de uma figurinha (para contexto no histórico). */
  async getStickerEntry(stickerId: string): Promise<StickerEntry | null> {
    const all = await this.loadManifests();
    return all.find((e) => e.id === stickerId) ?? null;
  }

  /** Caracteres permitidos em pack/num (evita path traversal). */
  private static readonly SAFE_PACK_NUM = /^[a-zA-Z0-9_-]+$/;

  /** Retorna o path absoluto do arquivo .webp para o id (ex: "1-5" -> .../1/5.webp). */
  async getStickerPath(stickerId: string): Promise<string | null> {
    const parts = stickerId.split('-');
    if (parts.length !== 2) return null;
    const [pack, num] = parts;
    if (!pack || !num) return null;
    if (!StickerService.SAFE_PACK_NUM.test(pack) || !StickerService.SAFE_PACK_NUM.test(num)) {
      return null;
    }
    const base = resolve(this.stickersDir);
    const filePath = resolve(base, pack, `${num}.webp`);
    if (relative(base, filePath).startsWith('..')) {
      return null;
    }
    try {
      await access(filePath);
      return filePath;
    } catch {
      return null;
    }
  }

  /** Registra um uso da figurinha (incrementa contador e persiste). */
  async recordUsage(stickerId: string): Promise<void> {
    this.lastSavePromise = this.lastSavePromise.then(async () => {
      const usage = await this.loadUsage();
      usage[stickerId] = (usage[stickerId] ?? 0) + 1;
      await this.saveUsage(usage);
    });
    return this.lastSavePromise;
  }
}
