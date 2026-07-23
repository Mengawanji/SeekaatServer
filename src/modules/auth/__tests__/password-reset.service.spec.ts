import { PasswordResetService } from '../application/services/password-reset.service';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { IPasswordResetTokenRepository } from '../domain/repositories/password-reset-token.repository.interface';
import { IMailerService } from '../infrastructure/external/mailer/mailer.interface';
import { AppConfigService } from '../../../config/app-config.service';
import { InvalidOrExpiredTokenException } from '../domain/exceptions/invalid-or-expired-token.exception';

describe('PasswordResetService', () => {
  let service: PasswordResetService;
  let userRepository: jest.Mocked<IUserRepository>;
  let tokenRepository: jest.Mocked<IPasswordResetTokenRepository>;
  let mailer: jest.Mocked<IMailerService>;
  let appConfig: Pick<AppConfigService, 'frontendUrl'>;

  beforeEach(() => {
    userRepository = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePasswordHash: jest.fn(),
      markEmailVerified: jest.fn(),
      updateLastLoginAt: jest.fn(),
    };
    tokenRepository = {
      create: jest.fn(),
      findByTokenHash: jest.fn(),
      markUsedAndResetPassword: jest.fn(),
    };
    mailer = { sendMail: jest.fn().mockResolvedValue(undefined) };
    appConfig = { frontendUrl: 'http://localhost:3001' };

    service = new PasswordResetService(
      userRepository,
      tokenRepository,
      mailer,
      appConfig as AppConfigService,
    );
  });

  describe('forgotPassword', () => {
    it('sends a reset email and returns the generic message when the user exists', async () => {
      userRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'student@example.com',
      } as never);

      const result = await service.forgotPassword({
        email: 'student@example.com',
      });

      expect(tokenRepository.create).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(Date),
      );
      expect(mailer.sendMail).toHaveBeenCalled();
      expect(result.message).toContain('password reset link');
    });

    it('returns the same generic message without creating a token when the user does not exist', async () => {
      userRepository.findByEmail.mockResolvedValue(null);

      const result = await service.forgotPassword({
        email: 'nobody@example.com',
      });

      expect(tokenRepository.create).not.toHaveBeenCalled();
      expect(mailer.sendMail).not.toHaveBeenCalled();
      expect(result.message).toContain('password reset link');
    });

    it('does not fail the request when the mailer throws', async () => {
      userRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'student@example.com',
      } as never);
      mailer.sendMail.mockRejectedValueOnce(new Error('smtp down'));

      await expect(
        service.forgotPassword({ email: 'student@example.com' }),
      ).resolves.toMatchObject({ message: expect.any(String) });
    });
  });

  describe('resetPassword', () => {
    it('throws InvalidOrExpiredTokenException when the token is unknown', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue(null);
      await expect(
        service.resetPassword({ token: 'raw', newPassword: 'NewPass123' }),
      ).rejects.toThrow(InvalidOrExpiredTokenException);
    });

    it('throws InvalidOrExpiredTokenException when already used', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue({
        id: 't-1',
        userId: 'user-1',
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 10_000),
      } as never);
      await expect(
        service.resetPassword({ token: 'raw', newPassword: 'NewPass123' }),
      ).rejects.toThrow(InvalidOrExpiredTokenException);
    });

    it('throws InvalidOrExpiredTokenException when expired', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue({
        id: 't-1',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() - 10_000),
      } as never);
      await expect(
        service.resetPassword({ token: 'raw', newPassword: 'NewPass123' }),
      ).rejects.toThrow(InvalidOrExpiredTokenException);
    });

    it('hashes the new password and revokes every session via the repository transaction', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue({
        id: 't-1',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() + 10_000),
      } as never);

      const result = await service.resetPassword({
        token: 'raw',
        newPassword: 'NewPass123',
      });

      expect(tokenRepository.markUsedAndResetPassword).toHaveBeenCalledTimes(1);
      const [tokenId, userId, newHash] =
        tokenRepository.markUsedAndResetPassword.mock.calls[0];
      expect(tokenId).toBe('t-1');
      expect(userId).toBe('user-1');
      expect(newHash).not.toBe('NewPass123');
      expect(result.message).toContain('Password reset');
    });
  });
});
