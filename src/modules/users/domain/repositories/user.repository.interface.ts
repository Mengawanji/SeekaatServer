import { Role, User } from '@prisma/client';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
}

export interface UserListFilters {
  role?: Role;
  isSuspended?: boolean;
  /** Case-insensitive substring match against email/firstName/lastName. */
  search?: string;
}

export interface PaginatedUsers {
  data: User[];
  total: number;
}

/**
 * Owned by `users` for profile CRUD, admin listing, and suspend/reinstate —
 * distinct from `auth`'s own `UserRepository`, which owns identity concerns
 * (register/login/OAuth-link) over the same `users` table. See
 * auth/domain/repositories/user.repository.interface.ts for why both exist.
 */
export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  updateProfile(id: string, input: UpdateProfileInput): Promise<User>;
  updatePasswordHash(id: string, passwordHash: string): Promise<void>;
  findMany(
    filters: UserListFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedUsers>;
  /** Sets `isSuspended = true` and writes a `USER_SUSPENDED` AuditLog row, atomically. */
  suspend(targetId: string, actorId: string): Promise<User>;
  /** Sets `isSuspended = false` and writes a `USER_REINSTATED` AuditLog row, atomically. */
  reinstate(targetId: string, actorId: string): Promise<User>;
}
