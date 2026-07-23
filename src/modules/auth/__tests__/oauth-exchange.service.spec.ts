import { Role } from '@prisma/client';
import { OAuthExchangeService } from '../application/services/oauth-exchange.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { TokenService } from '../application/services/token.service';
import { InvalidOAuthExchangeCodeException } from '../domain/exceptions/invalid-oauth-exchange-code.exception';
import { InvalidRefreshTokenException } from '../domain/exceptions/invalid-refresh-token.exception';
import { OAUTH_EXCHANGE_REDIS_PREFIX } from '../auth.constants';

describe('OAuthExchangeService', () => {
  let service: OAuthExchangeService;
  let redis: { set: jest.Mock; getdel: jest.Mock };
  let userRepository: jest.Mocked<IUserRepository>;
  let tokenService: jest.Mocked<Pick<TokenService, 'createSession'>>;
  const device = { deviceLabel: 'Chrome', ipAddress: '127.0.0.1' };

  beforeEach(() => {
    redis = { set: jest.fn(), getdel: jest.fn() };
    userRepository = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePasswordHash: jest.fn(),
      markEmailVerified: jest.fn(),
      updateLastLoginAt: jest.fn(),
    };
    tokenService = {
      createSession: jest
        .fn()
        .mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' }),
    };

    service = new OAuthExchangeService(
      redis as never,
      userRepository,
      tokenService as unknown as TokenService,
    );
  });

  describe('createExchangeCode', () => {
    it('stores the userId in Redis under the exchange-code prefix with a TTL', async () => {
      const code = await service.createExchangeCode('user-1');

      expect(typeof code).toBe('string');
      expect(redis.set).toHaveBeenCalledWith(
        OAUTH_EXCHANGE_REDIS_PREFIX + code,
        'user-1',
        'EX',
        expect.any(Number),
      );
    });
  });

  describe('exchange', () => {
    it('throws InvalidOAuthExchangeCodeException when the code is unknown/expired/already used', async () => {
      redis.getdel.mockResolvedValue(null);
      await expect(service.exchange('bad-code', device)).rejects.toThrow(
        InvalidOAuthExchangeCodeException,
      );
    });

    it('throws InvalidRefreshTokenException if the code was valid but the user no longer exists', async () => {
      redis.getdel.mockResolvedValue('ghost-user');
      userRepository.findById.mockResolvedValue(null);

      await expect(service.exchange('good-code', device)).rejects.toThrow(
        InvalidRefreshTokenException,
      );
    });

    it('issues a session for the user referenced by a valid code, deleting it atomically', async () => {
      redis.getdel.mockResolvedValue('user-1');
      userRepository.findById.mockResolvedValue({
        id: 'user-1',
        email: 'student@example.com',
        role: Role.STUDENT,
        firstName: 'Ada',
        lastName: 'Lovelace',
        avatarUrl: null,
        isEmailVerified: true,
        createdAt: new Date(),
      } as never);

      const { response, refreshToken } = await service.exchange(
        'good-code',
        device,
      );

      expect(redis.getdel).toHaveBeenCalledWith(
        OAUTH_EXCHANGE_REDIS_PREFIX + 'good-code',
      );
      expect(response.accessToken).toBe('access');
      expect(refreshToken).toBe('refresh');
      expect(tokenService.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1' }),
        device,
      );
    });
  });
});
