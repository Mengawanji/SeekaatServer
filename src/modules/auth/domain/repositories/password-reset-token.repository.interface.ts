import { PasswordResetToken } from '@prisma/client';

export const PASSWORD_RESET_TOKEN_REPOSITORY = Symbol(
  'PASSWORD_RESET_TOKEN_REPOSITORY',
);

export interface IPasswordResetTokenRepository {
  create(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<PasswordResetToken>;
  findByTokenHash(tokenHash: string): Promise<PasswordResetToken | null>;
  /**
   * Marks the token used, sets the new password hash, and revokes every
   * refresh token family for the user — all in one transaction. A password
   * reset must invalidate every existing session (coding-standards.md §5's
   * theft-protection intent extended to the password-change case).
   */
  markUsedAndResetPassword(
    tokenId: string,
    userId: string,
    newPasswordHash: string,
  ): Promise<void>;
}
