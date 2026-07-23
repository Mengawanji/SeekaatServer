import { Module } from '@nestjs/common';
import { AuthController } from './presentation/controllers/auth.controller';
import { RegisterService } from './application/services/register.service';
import { LoginService } from './application/services/login.service';
import { RefreshService } from './application/services/refresh.service';
import { LogoutService } from './application/services/logout.service';
import { TokenService } from './application/services/token.service';
import { EmailVerificationService } from './application/services/email-verification.service';
import { PasswordResetService } from './application/services/password-reset.service';
import { GoogleOAuthLinkService } from './application/services/google-oauth-link.service';
import { OAuthExchangeService } from './application/services/oauth-exchange.service';
import { USER_REPOSITORY } from './domain/repositories/user.repository.interface';
import { UserRepository } from './infrastructure/persistence/user.repository';
import { REFRESH_TOKEN_REPOSITORY } from './domain/repositories/refresh-token.repository.interface';
import { RefreshTokenRepository } from './infrastructure/persistence/refresh-token.repository';
import { EMAIL_VERIFICATION_TOKEN_REPOSITORY } from './domain/repositories/email-verification-token.repository.interface';
import { EmailVerificationTokenRepository } from './infrastructure/persistence/email-verification-token.repository';
import { PASSWORD_RESET_TOKEN_REPOSITORY } from './domain/repositories/password-reset-token.repository.interface';
import { PasswordResetTokenRepository } from './infrastructure/persistence/password-reset-token.repository';
import { OAUTH_ACCOUNT_REPOSITORY } from './domain/repositories/oauth-account.repository.interface';
import { OAuthAccountRepository } from './infrastructure/persistence/oauth-account.repository';
import { MAILER_SERVICE } from './infrastructure/external/mailer/mailer.interface';
import { NodemailerMailerService } from './infrastructure/external/mailer/nodemailer-mailer.service';
import { GoogleStrategy } from './infrastructure/external/oauth/google.strategy';

@Module({
  controllers: [AuthController],
  providers: [
    // Application services
    RegisterService,
    LoginService,
    RefreshService,
    LogoutService,
    TokenService,
    EmailVerificationService,
    PasswordResetService,
    GoogleOAuthLinkService,
    OAuthExchangeService,

    // Infrastructure — Passport strategy
    GoogleStrategy,

    // Infrastructure — persistence (repository interface -> Prisma impl)
    { provide: USER_REPOSITORY, useClass: UserRepository },
    { provide: REFRESH_TOKEN_REPOSITORY, useClass: RefreshTokenRepository },
    {
      provide: EMAIL_VERIFICATION_TOKEN_REPOSITORY,
      useClass: EmailVerificationTokenRepository,
    },
    {
      provide: PASSWORD_RESET_TOKEN_REPOSITORY,
      useClass: PasswordResetTokenRepository,
    },
    { provide: OAUTH_ACCOUNT_REPOSITORY, useClass: OAuthAccountRepository },

    // Infrastructure — external (mailer interface -> nodemailer impl)
    { provide: MAILER_SERVICE, useClass: NodemailerMailerService },
  ],
})
export class AuthModule {}
