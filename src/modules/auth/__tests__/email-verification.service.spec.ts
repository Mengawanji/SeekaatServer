import { EmailVerificationService } from '../application/services/email-verification.service';
import { IEmailVerificationTokenRepository } from '../domain/repositories/email-verification-token.repository.interface';
import { IUserRepository } from '../domain/repositories/user.repository.interface';
import { IMailerService } from '../infrastructure/external/mailer/mailer.interface';
import { AppConfigService } from '../../../config/app-config.service';
import { InvalidOrExpiredTokenException } from '../domain/exceptions/invalid-or-expired-token.exception';

describe('EmailVerificationService', () => {
  let service: EmailVerificationService;
  let tokenRepository: jest.Mocked<IEmailVerificationTokenRepository>;
  let userRepository: jest.Mocked<IUserRepository>;
  let mailer: jest.Mocked<IMailerService>;
  let appConfig: Pick<AppConfigService, 'frontendUrl'>;

  beforeEach(() => {
    tokenRepository = {
      create: jest.fn(),
      findByTokenHash: jest.fn(),
      markUsedAndVerifyUser: jest.fn(),
    };
    userRepository = {
      create: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      updatePasswordHash: jest.fn(),
      markEmailVerified: jest.fn(),
      updateLastLoginAt: jest.fn(),
    };
    mailer = { sendMail: jest.fn().mockResolvedValue(undefined) };
    appConfig = { frontendUrl: 'http://localhost:3001' };

    service = new EmailVerificationService(
      tokenRepository,
      userRepository,
      mailer,
      appConfig as AppConfigService,
    );
  });

  describe('sendVerificationEmail', () => {
    it('creates a token and emails a verify link, tolerating mailer failures', async () => {
      mailer.sendMail.mockRejectedValueOnce(new Error('smtp down'));

      await expect(
        service.sendVerificationEmail('user-1', 'student@example.com'),
      ).resolves.toBeUndefined();

      expect(tokenRepository.create).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(Date),
      );
      expect(mailer.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'student@example.com' }),
      );
    });
  });

  describe('verifyEmail', () => {
    it('throws InvalidOrExpiredTokenException when the token is unknown', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue(null);
      await expect(service.verifyEmail({ token: 'raw' })).rejects.toThrow(
        InvalidOrExpiredTokenException,
      );
    });

    it('throws InvalidOrExpiredTokenException when already used', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue({
        id: 't-1',
        userId: 'user-1',
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 10_000),
      } as never);
      await expect(service.verifyEmail({ token: 'raw' })).rejects.toThrow(
        InvalidOrExpiredTokenException,
      );
    });

    it('throws InvalidOrExpiredTokenException when expired', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue({
        id: 't-1',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() - 10_000),
      } as never);
      await expect(service.verifyEmail({ token: 'raw' })).rejects.toThrow(
        InvalidOrExpiredTokenException,
      );
    });

    it('marks the token used and the user verified on success', async () => {
      tokenRepository.findByTokenHash.mockResolvedValue({
        id: 't-1',
        userId: 'user-1',
        usedAt: null,
        expiresAt: new Date(Date.now() + 10_000),
      } as never);

      const result = await service.verifyEmail({ token: 'raw' });

      expect(tokenRepository.markUsedAndVerifyUser).toHaveBeenCalledWith(
        't-1',
        'user-1',
      );
      expect(result.message).toContain('verified');
    });
  });

  describe('resendVerification', () => {
    it('sends a new email when the user exists and is unverified', async () => {
      userRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'student@example.com',
        isEmailVerified: false,
      } as never);

      const result = await service.resendVerification({
        email: 'student@example.com',
      });

      expect(tokenRepository.create).toHaveBeenCalled();
      expect(result.message).toContain('verification link');
    });

    it('returns the same generic message without sending when the user is already verified', async () => {
      userRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'student@example.com',
        isEmailVerified: true,
      } as never);

      const result = await service.resendVerification({
        email: 'student@example.com',
      });

      expect(tokenRepository.create).not.toHaveBeenCalled();
      expect(result.message).toContain('verification link');
    });

    it('returns the same generic message without sending when the user does not exist', async () => {
      userRepository.findByEmail.mockResolvedValue(null);

      const result = await service.resendVerification({
        email: 'nobody@example.com',
      });

      expect(tokenRepository.create).not.toHaveBeenCalled();
      expect(result.message).toContain('verification link');
    });
  });
});
