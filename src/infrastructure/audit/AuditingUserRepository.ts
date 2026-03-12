import type { IUserRepository, User } from '../../domain/ports/IUserRepository.js';
import type { IAuditLogger } from '../../domain/ports/IAuditLogger.js';

/**
 * Decorator that audits every user save (create/update). Actor is "system";
 * for command-level actor (e.g. admin chatId) the command can log separately.
 */
export class AuditingUserRepository implements IUserRepository {
  constructor(
    private readonly inner: IUserRepository,
    private readonly audit: IAuditLogger
  ) {}

  async findById(id: string): Promise<User | null> {
    return this.inner.findById(id);
  }

  async findAll(): Promise<User[]> {
    return this.inner.findAll();
  }

  async save(user: User): Promise<void> {
    const existing = await this.inner.findById(user.id);
    const isCreate = !existing;
    await this.inner.save(user);
    await this.audit.log({
      action: isCreate ? 'user.create' : 'user.update',
      resource: 'user',
      resourceId: user.id,
      actor: 'system',
      details: {
        username: user.username,
        isAuthorized: user.isAuthorized,
        registeredAt: user.registeredAt,
      },
    });
  }
}
