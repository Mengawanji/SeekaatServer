import { RefreshToken } from '@prisma/client';

export const REFRESH_TOKEN_REPOSITORY = Symbol('REFRESH_TOKEN_REPOSITORY');

export interface CreateRefreshTokenInput {
  userId: string;
  tokenHash: string;
  familyId: string;
  deviceLabel?: string | null;
  ipAddress?: string | null;
  expiresAt: Date;
}

export interface IRefreshTokenRepository {
  create(input: CreateRefreshTokenInput): Promise<RefreshToken>;
  findByTokenHash(tokenHash: string): Promise<RefreshToken | null>;
  /** Rotation: revoke the old token and insert its replacement atomically. */
  revokeAndReplace(
    oldTokenId: string,
    replacement: CreateRefreshTokenInput,
  ): Promise<RefreshToken>;
  /** Theft-detection response: revoke every token sharing this family. */
  revokeFamily(familyId: string): Promise<void>;
  /** logout-all: revoke every token belonging to the user, across all families. */
  revokeAllForUser(userId: string): Promise<void>;
}
