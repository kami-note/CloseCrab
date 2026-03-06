export interface User {
  id: string;
  username?: string;
  isAuthorized: boolean;
  registeredAt: number;
}

export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  save(user: User): Promise<void>;
  findAll(): Promise<User[]>;
}
