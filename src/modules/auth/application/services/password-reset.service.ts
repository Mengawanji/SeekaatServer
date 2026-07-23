import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../../../config/app-config.service';
import { hashPassword } from '../../../../utils/argon2.util';
import {
  generateSecureToken,
  hashToken,
} from '../../../../utils/secure-token.util';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import {
  type IPasswordResetTokenRepository,
  PASSWORD_RESET_TOKEN_REPOSITORY,
} from '../../domain/repositories/password-reset-token.repository.interface';
import { InvalidOrExpiredTokenException } from '../../domain/exceptions/invalid-or-expired-token.exception';
import {
  type IMailerService,
  MAILER_SERVICE,
} from '../../infrastructure/external/mailer/mailer.interface';
import { passwordResetEmail } from '../../infrastructure/external/mailer/auth-email-templates';
import { PASSWORD_RESET_TOKEN_TTL_MS } from '../../auth.constants';
import { ForgotPasswordDto } from '../dto/forgot-password.dto';
import { ResetPasswordDto } from '../dto/reset-password.dto';
import { MessageResponseDto } from '../dto/auth-response.dto';

const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account exists for this email, a password reset link has been sent.';

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    @Inject(PASSWORD_RESET_TOKEN_REPOSITORY)
    private readonly tokenRepository: IPasswordResetTokenRepository,
    @Inject(MAILER_SERVICE) private readonly mailer: IMailerService,
    private readonly appConfig: AppConfigService,
  ) {}

  /** Always returns the same generic message to avoid leaking account existence. */
  async forgotPassword(dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    const user = await this.userRepository.findByEmail(dto.email);
    if (user) {
      const { token, tokenHash } = generateSecureToken();
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);
      await this.tokenRepository.create(user.id, tokenHash, expiresAt);

      const resetUrl = `${this.appConfig.frontendUrl}/reset-password?token=${token}`;
      try {
        await this.mailer.sendMail(passwordResetEmail(user.email, resetUrl));
      } catch (error) {
        this.logger.error(
          `Failed to send password reset email to ${user.email}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return new MessageResponseDto(GENERIC_FORGOT_PASSWORD_MESSAGE);
  }

  async resetPassword(dto: ResetPasswordDto): Promise<MessageResponseDto> {
    const record = await this.tokenRepository.findByTokenHash(
      hashToken(dto.token),
    );
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw new InvalidOrExpiredTokenException('password reset');
    }

    const newPasswordHash = await hashPassword(dto.newPassword);
    // Marks the token used, sets the new password hash, and revokes every
    // refresh token family for the user, all in one transaction — a
    // password reset must invalidate every existing session.
    await this.tokenRepository.markUsedAndResetPassword(
      record.id,
      record.userId,
      newPasswordHash,
    );

    return new MessageResponseDto('Password reset successfully.');
  }
}
