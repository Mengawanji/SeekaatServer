import { Injectable } from '@nestjs/common';
import { OAuthAccount, OAuthProvider, User } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { IOAuthAccountRepository } from '../../domain/repositories/oauth-account.repository.interface';
import { OAuthEmailNotVerifiedException } from '../../domain/exceptions/oauth-email-not-verified.exception';

@Injectable()
export class OAuthAccountRepository implements IOAuthAccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByProviderAccountId(
    provider: OAuthProvider,
    providerAccountId: string,
  ): Promise<OAuthAccount | null> {
    return this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider, providerAccountId } },
    });
  }

  async linkOrCreateUser(input: {
    provider: OAuthProvider;
    providerAccountId: string;
    email: string;
    emailVerifiedByProvider: boolean;
    firstName: string;
    lastName: string;
    avatarUrl?: string | null;
  }): Promise<User> {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existingUser) {
      if (!input.emailVerifiedByProvider) {
        throw new OAuthEmailNotVerifiedException();
      }
      await this.prisma.oAuthAccount.create({
        data: {
          userId: existingUser.id,
          provider: input.provider,
          providerAccountId: input.providerAccountId,
        },
      });
      return existingUser;
    }

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          passwordHash: null,
          firstName: input.firstName,
          lastName: input.lastName,
          avatarUrl: input.avatarUrl,
          isEmailVerified: input.emailVerifiedByProvider,
        },
      });
      await tx.oAuthAccount.create({
        data: {
          userId: user.id,
          provider: input.provider,
          providerAccountId: input.providerAccountId,
        },
      });
      return user;
    });
  }
}
