import { OAuthAccount, OAuthProvider, User } from '@prisma/client';

export const OAUTH_ACCOUNT_REPOSITORY = Symbol('OAUTH_ACCOUNT_REPOSITORY');

export interface IOAuthAccountRepository {
  findByProviderAccountId(
    provider: OAuthProvider,
    providerAccountId: string,
  ): Promise<OAuthAccount | null>;
  /**
   * Auto-link flow (architecture.md §5): if a `User` with this verified
   * email already exists, attach a new `OAuthAccount` to it; otherwise
   * create both the `User` and the `OAuthAccount` together. Always
   * transactional — never leaves an `OAuthAccount` without its `User`.
   */
  linkOrCreateUser(input: {
    provider: OAuthProvider;
    providerAccountId: string;
    email: string;
    /** Provider-asserted verification, required for auto-linking to an existing User — see OAuthEmailNotVerifiedException. */
    emailVerifiedByProvider: boolean;
    firstName: string;
    lastName: string;
    avatarUrl?: string | null;
  }): Promise<User>;
}
