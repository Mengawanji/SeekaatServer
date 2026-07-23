import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  generateSecureToken,
  hashToken,
} from '../../../../utils/secure-token.util';
import {
  EMAIL_VERIFICATION_TOKEN_REPOSITORY,
  type IEmailVerificationTokenRepository,
} from '../../domain/repositories/email-verification-token.repository.interface';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { InvalidOrExpiredTokenException } from '../../domain/exceptions/invalid-or-expired-token.exception';
import {
  type IMailerService,
  MAILER_SERVICE,
} from '../../infrastructure/external/mailer/mailer.interface';
import { verificationEmail } from '../../infrastructure/external/mailer/auth-email-templates';
import { EMAIL_VERIFICATION_TOKEN_TTL_MS } from '../../auth.constants';
import { VerifyEmailDto } from '../dto/verify-email.dto';
import { ResendVerificationDto } from '../dto/resend-verification.dto';
import { MessageResponseDto } from '../dto/auth-response.dto';

const GENERIC_RESEND_MESSAGE =
  'If an account exists for this email and is not yet verified, a new verification link has been sent.';

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    @Inject(EMAIL_VERIFICATION_TOKEN_REPOSITORY)
    private readonly tokenRepository: IEmailVerificationTokenRepository,
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    @Inject(MAILER_SERVICE) private readonly mailer: IMailerService,
    private readonly appConfig: AppConfigService,
  ) {}

  /** Creates a fresh token and emails it. Used by both register and resend-verification. */
  async sendVerificationEmail(userId: string, email: string): Promise<void> {
    const { token, tokenHash } = generateSecureToken();
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TOKEN_TTL_MS);
    await this.tokenRepository.create(userId, tokenHash, expiresAt);

    const verifyUrl = `${this.appConfig.frontendUrl}/verify-email?token=${token}`;
    try {
      await this.mailer.sendMail(verificationEmail(email, verifyUrl));
    } catch (error) {
      // The token row is already committed — a transient mail-provider
      // failure must not fail the caller's request (register/resend both
      // return success regardless; the user can request another resend).
      this.logger.error(
        `Failed to send verification email to ${email}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async verifyEmail(dto: VerifyEmailDto): Promise<MessageResponseDto> {
    const record = await this.tokenRepository.findByTokenHash(
      hashToken(dto.token),
    );
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw new InvalidOrExpiredTokenException('verification');
    }

    await this.tokenRepository.markUsedAndVerifyUser(record.id, record.userId);
    return new MessageResponseDto('Email verified successfully.');
  }

  /** Always returns the same generic message to avoid leaking account existence. */
  async resendVerification(
    dto: ResendVerificationDto,
  ): Promise<MessageResponseDto> {
    const user = await this.userRepository.findByEmail(dto.email);
    if (user && !user.isEmailVerified) {
      await this.sendVerificationEmail(user.id, user.email);
    }
    return new MessageResponseDto(GENERIC_RESEND_MESSAGE);
  }
}
