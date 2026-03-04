import { readFile, writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import type { IConversationSessionRepository } from '../../domain/ports/IConversationSessionRepository.js';
import type { ConversationTurn } from '../../domain/entities/ConversationTurn.js';

/** Garante que chatId é seguro para usar como nome de arquivo (Telegram usa números ou strings numéricas). */
function safeFilename(chatId: string): string {
  return chatId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Persiste o histórico de conversa em arquivos JSON (um por chat).
 * Mantém contexto após reinício do bot. Diretório configurável via constructor.
 */
export class FileConversationSessionRepository implements IConversationSessionRepository {
  private readonly dir: string;
  private readonly pendingByChat = new Map<string, Promise<void>>();
  private initialized = false;

  constructor(dir: string = './data/sessions') {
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

  private async readTurns(chatId: string): Promise<ConversationTurn[]> {
    await this.ensureDir();
    const path = this.filePath(chatId);
    try {
      const raw = await readFile(path, 'utf-8');
      const parsed = JSON.parse(raw) as ConversationTurn[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeTurns(chatId: string, turns: ConversationTurn[]): Promise<void> {
    await this.ensureDir();
    await writeFile(this.filePath(chatId), JSON.stringify(turns, null, 0), 'utf-8');
  }

  async getRecent(chatId: string, limit: number): Promise<ConversationTurn[]> {
    const list = await this.readTurns(chatId);
    if (limit <= 0 || list.length <= limit) return list;
    return list.slice(-limit);
  }

  async append(chatId: string, turn: ConversationTurn): Promise<void> {
    const previous = this.pendingByChat.get(chatId);
    const promise = (previous ?? Promise.resolve())
      .then(async () => {
        const list = await this.readTurns(chatId);
        list.push(turn);
        await this.writeTurns(chatId, list);
      })
      .finally(() => {
        if (this.pendingByChat.get(chatId) === promise) {
          this.pendingByChat.delete(chatId);
        }
      });
    this.pendingByChat.set(chatId, promise);
    await promise;
  }

  async markLastAssistantReadAt(chatId: string, readAt: number): Promise<void> {
    const previous = this.pendingByChat.get(chatId);
    const promise = (previous ?? Promise.resolve())
      .then(async () => {
        const list = await this.readTurns(chatId);
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].role === 'assistant') {
            list[i] = { ...list[i], readAt };
            await this.writeTurns(chatId, list);
            return;
          }
        }
      })
      .finally(() => {
        if (this.pendingByChat.get(chatId) === promise) {
          this.pendingByChat.delete(chatId);
        }
      });
    this.pendingByChat.set(chatId, promise);
    await promise;
  }
}
