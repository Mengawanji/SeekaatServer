import { OAuthProvider } from '@prisma/client';
import { GoogleOAuthLinkService } from '../application/services/google-oauth-link.service';
import { IOAuthAccountRepository } from '../domain/repositories/oauth-account.repository.interface';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { GoogleProfile } from '../infrastructure/external/oauth/google-profile.type';

describe('GoogleOAuthLinkService', () => {
  let service: GoogleOAuthLinkService;
  let oauthAccountRepository: jest.Mocked<IOAuthAccountRepository>;
  let userRepository: jest.Mocked<IUserRepository>;

  const profile: GoogleProfile = {
    providerAccountId: 'google-123',
    email: 'student@example.com',
    emailVerified: true,
    firstName: 'Ada',
    lastName: 'Lovelace',
    avatarUrl: 'https://example.com/avatar.png',
  };

  beforeEach(() => {
    oauthAccountRepository = {
      findByProviderAccountId: jest.fn(),
      linkOrCreateUser: jest.fn(),
    };
    userRepository = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePasswordHash: jest.fn(),
      markEmailVerified: jest.fn(),
      updateLastLoginAt: jest.fn(),
    };

    service = new GoogleOAuthLinkService(
      oauthAccountRepository,
      userRepository,
    );
  });

  it('returns the already-linked user without re-inserting an OAuthAccount', async () => {
    oauthAccountRepository.findByProviderAccountId.mockResolvedValue({
      userId: 'user-1',
    } as never);
    userRepository.findById.mockResolvedValue({ id: 'user-1' } as never);

    const result = await service.linkOrCreate(profile);

    expect(result).toEqual({ id: 'user-1' });
    expect(oauthAccountRepository.linkOrCreateUser).not.toHaveBeenCalled();
  });

  it('delegates to linkOrCreateUser (auto-link-by-email or create) for a first-time Google login', async () => {
    oauthAccountRepository.findByProviderAccountId.mockResolvedValue(null);
    oauthAccountRepository.linkOrCreateUser.mockResolvedValue({
      id: 'user-2',
    } as never);

    const result = await service.linkOrCreate(profile);

    expect(result).toEqual({ id: 'user-2' });
    expect(oauthAccountRepository.linkOrCreateUser).toHaveBeenCalledWith({
      provider: OAuthProvider.GOOGLE,
      providerAccountId: profile.providerAccountId,
      email: profile.email,
      emailVerifiedByProvider: true,
      firstName: profile.firstName,
      lastName: profile.lastName,
      avatarUrl: profile.avatarUrl,
    });
  });

  it('throws if an OAuthAccount references a user that no longer exists', async () => {
    oauthAccountRepository.findByProviderAccountId.mockResolvedValue({
      userId: 'ghost',
    } as never);
    userRepository.findById.mockResolvedValue(null);

    await expect(service.linkOrCreate(profile)).rejects.toThrow();
  });
});
