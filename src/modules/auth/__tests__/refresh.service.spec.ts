import { Role } from '@prisma/client';
import { RefreshService } from '../application/services/refresh.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { TokenService } from '../application/services/token.service';
import { InvalidRefreshTokenException } from '../domain/exceptions/invalid-refresh-token.exception';
import { AccountSuspendedException } from '../domain/exceptions/account-suspended.exception';
import { RefreshTokenReuseDetectedException } from '../domain/exceptions/refresh-token-reuse-detected.exception';

describe('RefreshService', () => {
  let service: RefreshService;
  let userRepository: jest.Mocked<IUserRepository>;
  let tokenService: jest.Mocked<
    Pick<TokenService, 'rotateSession' | 'generateAccessToken'>
  >;
  const device = { deviceLabel: 'Chrome', ipAddress: '127.0.0.1' };

  beforeEach(() => {
    userRepository = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePasswordHash: jest.fn(),
      markEmailVerified: jest.fn(),
      updateLastLoginAt: jest.fn(),
    };
    tokenService = {
      rotateSession: jest.fn(),
      generateAccessToken: jest.fn().mockReturnValue('new-access-token'),
    };

    service = new RefreshService(
      userRepository,
      tokenService as unknown as TokenService,
    );
  });

  it('propagates RefreshTokenReuseDetectedException from TokenService unchanged', async () => {
    tokenService.rotateSession.mockRejectedValue(
      new RefreshTokenReuseDetectedException(),
    );
    await expect(service.refresh('raw', device)).rejects.toThrow(
      RefreshTokenReuseDetectedException,
    );
  });

  it('throws InvalidRefreshTokenException if the owning user no longer exists', async () => {
    tokenService.rotateSession.mockResolvedValue({
      refreshToken: 'new-raw',
      userId: 'ghost-user',
    });
    userRepository.findById.mockResolvedValue(null);

    await expect(service.refresh('raw', device)).rejects.toThrow(
      InvalidRefreshTokenException,
    );
  });

  it('throws AccountSuspendedException if the user was suspended after the token was issued', async () => {
    tokenService.rotateSession.mockResolvedValue({
      refreshToken: 'new-raw',
      userId: 'user-1',
    });
    userRepository.findById.mockResolvedValue({
      id: 'user-1',
      isSuspended: true,
    } as never);

    await expect(service.refresh('raw', device)).rejects.toThrow(
      AccountSuspendedException,
    );
  });

  it('returns a new access token and the rotated refresh token on success', async () => {
    tokenService.rotateSession.mockResolvedValue({
      refreshToken: 'new-raw',
      userId: 'user-1',
    });
    userRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'student@example.com',
      role: Role.STUDENT,
      isSuspended: false,
    } as never);

    const result = await service.refresh('raw', device);

    expect(result.response.accessToken).toBe('new-access-token');
    expect(result.refreshToken).toBe('new-raw');
    expect(tokenService.generateAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'user-1' }),
    );
  });
});
