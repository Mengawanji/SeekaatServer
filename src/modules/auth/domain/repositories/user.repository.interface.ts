import { User } from '@prisma/client';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface CreateUserInput {
  email: string;
  passwordHash: string | null;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  isEmailVerified?: boolean;
}

/**
 * Owned by `auth` for the identity concerns it needs directly (register,
 * login, OAuth linking, password reset). `users` (Phase 2) will add its own
 * repository over the same table for profile CRUD/admin-list — see
 * dependency-graph.md's "auth ──► users" edge, which the `users` module
 * fulfils once it exists; auth cannot import a module that isn't built yet.
 */
export interface IUserRepository {
  create(input: CreateUserInput): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  updatePasswordHash(userId: string, passwordHash: string): Promise<void>;
  markEmailVerified(userId: string): Promise<void>;
  updateLastLoginAt(userId: string): Promise<void>;
}
