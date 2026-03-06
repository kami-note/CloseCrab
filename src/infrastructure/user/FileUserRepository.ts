import { readFile, writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import type { IUserRepository, User } from '../../domain/ports/IUserRepository.js';

/**
 * Persiste usuários em um arquivo JSON único.
 */
export class FileUserRepository implements IUserRepository {
  private readonly filePath: string;
  private readonly dir: string;
  private initialized = false;

  constructor(dir: string = './data/users') {
    this.dir = dir;
    this.filePath = join(this.dir, 'users.json');
  }

  private async ensureDir(): Promise<void> {
    if (this.initialized) return;
    await mkdir(this.dir, { recursive: true });
    this.initialized = true;
  }

  private async readUsers(): Promise<User[]> {
    await this.ensureDir();
    try {
      const raw = await readFile(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as User[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private async writeUsers(users: User[]): Promise<void> {
    await this.ensureDir();
    await writeFile(this.filePath, JSON.stringify(users, null, 2), 'utf-8');
  }

  async findById(id: string): Promise<User | null> {
    const users = await this.readUsers();
    return users.find(u => u.id === id) || null;
  }

  async save(user: User): Promise<void> {
    const users = await this.readUsers();
    const index = users.findIndex(u => u.id === user.id);
    if (index !== -1) {
      users[index] = user;
    } else {
      users.push(user);
    }
    await this.writeUsers(users);
  }

  async findAll(): Promise<User[]> {
    return this.readUsers();
  }
}
