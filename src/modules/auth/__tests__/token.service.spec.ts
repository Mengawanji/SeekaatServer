import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { TokenService } from '../application/services/token.service';
import { IRefreshTokenRepository } from '../domain/repositories/refresh-token.repository.interface';
import { InvalidRefreshTokenException } from '../domain/exceptions/invalid-refresh-token.exception';
import { RefreshTokenReuseDetectedException } from '../domain/exceptions/refresh-token-reuse-detected.exception';
import { AppConfigService } from '../../../config/app-config.service';

describe('TokenService', () => {
  let service: TokenService;
  let repository: jest.Mocked<IRefreshTokenRepository>;
  let jwtService: jest.Mocked<Pick<JwtService, 'sign'>>;
  let appConfig: Pick<AppConfigService, 'jwt'>;

  const user = {
    id: 'user-1',
    email: 'student@example.com',
    role: Role.STUDENT,
  };
  const device = { deviceLabel: 'Chrome', ipAddress: '127.0.0.1' };

  beforeEach(() => {
    repository = {
      create: jest.fn(),
      findByTokenHash: jest.fn(),
      revokeAndReplace: jest.fn(),
      revokeFamily: jest.fn(),
      revokeAllForUser: jest.fn(),
    };
    jwtService = { sign: jest.fn().mockReturnValue('signed.jwt.token') };
    appConfig = { jwt: { refreshExpiresIn: '30d' } as AppConfigService['jwt'] };

    service = new TokenService(
      jwtService as unknown as JwtService,
      appConfig as AppConfigService,
      repository,
    );
  });

  describe('generateAccessToken', () => {
    it('signs a payload with sub/email/role', () => {
      const token = service.generateAccessToken(user);
      expect(token).toBe('signed.jwt.token');
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: user.id,
        email: user.email,
        role: user.role,
      });
    });
  });

  describe('createSession', () => {
    it('persists a new refresh token row with a fresh familyId and returns both tokens', async () => {
      repository.create.mockResolvedValue({} as never);

      const result = await service.createSession(user, device);

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(typeof result.refreshToken).toBe('string');
      expect(result.refreshToken.length).toBeGreaterThan(0);

      expect(repository.create).toHaveBeenCalledTimes(1);
      const createArg = repository.create.mock.calls[0][0];
      expect(createArg.userId).toBe(user.id);
      expect(createArg.deviceLabel).toBe(device.deviceLabel);
      expect(createArg.ipAddress).toBe(device.ipAddress);
      expect(createArg.familyId).toEqual(expect.any(String));
      expect(createArg.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('rotateSession', () => {
    it('throws InvalidRefreshTokenException when the token is unknown', async () => {
      repository.findByTokenHash.mockResolvedValue(null);

      await expect(service.rotateSession('raw-token', device)).rejects.toThrow(
        InvalidRefreshTokenException,
      );
      expect(repository.revokeAndReplace).not.toHaveBeenCalled();
    });

    it('throws InvalidRefreshTokenException when the token is expired', async () => {
      repository.findByTokenHash.mockResolvedValue({
        id: 'rt-1',
        userId: user.id,
        familyId: 'family-1',
        isRevoked: false,
        expiresAt: new Date(Date.now() - 1000),
      } as never);

      await expect(service.rotateSession('raw-token', device)).rejects.toThrow(
        InvalidRefreshTokenException,
      );
    });

    it('revokes the whole family and throws RefreshTokenReuseDetectedException on replay of a revoked token', async () => {
      repository.findByTokenHash.mockResolvedValue({
        id: 'rt-1',
        userId: user.id,
        familyId: 'family-1',
        isRevoked: true,
        expiresAt: new Date(Date.now() + 100_000),
      } as never);

      await expect(service.rotateSession('raw-token', device)).rejects.toThrow(
        RefreshTokenReuseDetectedException,
      );

      expect(repository.revokeFamily).toHaveBeenCalledWith('family-1');
      expect(repository.revokeAndReplace).not.toHaveBeenCalled();
    });

    it('rotates a valid token: revokes the old one and creates a replacement in the same family', async () => {
      repository.findByTokenHash.mockResolvedValue({
        id: 'rt-1',
        userId: user.id,
        familyId: 'family-1',
        isRevoked: false,
        expiresAt: new Date(Date.now() + 100_000),
      } as never);
      repository.revokeAndReplace.mockResolvedValue({} as never);

      const result = await service.rotateSession('raw-token', device);

      expect(result.userId).toBe(user.id);
      expect(typeof result.refreshToken).toBe('string');
      expect(repository.revokeAndReplace).toHaveBeenCalledTimes(1);
      const [oldId, replacement] = repository.revokeAndReplace.mock.calls[0];
      expect(oldId).toBe('rt-1');
      expect(replacement.familyId).toBe('family-1');
      expect(replacement.userId).toBe(user.id);
    });
  });

  describe('revokeSessionByToken', () => {
    it('is a no-op when the token is unknown', async () => {
      repository.findByTokenHash.mockResolvedValue(null);
      await service.revokeSessionByToken('raw-token', user.id);
      expect(repository.revokeFamily).not.toHaveBeenCalled();
    });

    it('is a no-op when the token belongs to a different user', async () => {
      repository.findByTokenHash.mockResolvedValue({
        id: 'rt-1',
        userId: 'someone-else',
        familyId: 'family-1',
      } as never);
      await service.revokeSessionByToken('raw-token', user.id);
      expect(repository.revokeFamily).not.toHaveBeenCalled();
    });

    it("revokes only the token's family when it belongs to the caller", async () => {
      repository.findByTokenHash.mockResolvedValue({
        id: 'rt-1',
        userId: user.id,
        familyId: 'family-1',
      } as never);
      await service.revokeSessionByToken('raw-token', user.id);
      expect(repository.revokeFamily).toHaveBeenCalledWith('family-1');
    });
  });

  describe('revokeAllSessions', () => {
    it('delegates to the repository', async () => {
      await service.revokeAllSessions(user.id);
      expect(repository.revokeAllForUser).toHaveBeenCalledWith(user.id);
    });
  });
});
