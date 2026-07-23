import { EmailVerificationToken } from '@prisma/client';

export const EMAIL_VERIFICATION_TOKEN_REPOSITORY = Symbol(
  'EMAIL_VERIFICATION_TOKEN_REPOSITORY',
);

export interface IEmailVerificationTokenRepository {
  create(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<EmailVerificationToken>;
  findByTokenHash(tokenHash: string): Promise<EmailVerificationToken | null>;
  /** Marks the token used and the owning user verified in one transaction. */
  markUsedAndVerifyUser(tokenId: string, userId: string): Promise<void>;
}
