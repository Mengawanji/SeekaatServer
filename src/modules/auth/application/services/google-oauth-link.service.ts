import {
  Inject,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { OAuthProvider, User } from '@prisma/client';
import {
  type IOAuthAccountRepository,
  OAUTH_ACCOUNT_REPOSITORY,
} from '../../domain/repositories/oauth-account.repository.interface';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { GoogleProfile } from '../../infrastructure/external/oauth/google-profile.type';

@Injectable()
export class GoogleOAuthLinkService {
  constructor(
    @Inject(OAUTH_ACCOUNT_REPOSITORY)
    private readonly oauthAccountRepository: IOAuthAccountRepository,
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
  ) {}

  /**
   * Auto-links to an existing User by verified email, or creates a new one
   * (architecture.md §5). Checks for an already-linked `OAuthAccount` first
   * so a returning Google user never hits the email-match path again —
   * `(provider, providerAccountId)` is unique, so re-running the
   * link-or-create insert on every login would violate that constraint.
   */
  async linkOrCreate(profile: GoogleProfile): Promise<User> {
    const existingAccount =
      await this.oauthAccountRepository.findByProviderAccountId(
        OAuthProvider.GOOGLE,
        profile.providerAccountId,
      );
    if (existingAccount) {
      const user = await this.userRepository.findById(existingAccount.userId);
      if (!user) {
        throw new InternalServerErrorException(
          'OAuthAccount references a non-existent user',
        );
      }
      return user;
    }

    return this.oauthAccountRepository.linkOrCreateUser({
      provider: OAuthProvider.GOOGLE,
      providerAccountId: profile.providerAccountId,
      email: profile.email,
      emailVerifiedByProvider: profile.emailVerified,
      firstName: profile.firstName,
      lastName: profile.lastName,
      avatarUrl: profile.avatarUrl,
    });
  }
}
