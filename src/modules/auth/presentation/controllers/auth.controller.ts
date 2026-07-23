import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Get,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../../../decorators/public.decorator';
import { CurrentUser } from '../../../../decorators/current-user.decorator';
import type { JwtPayload } from '../../../../common/types/jwt-payload.type';
import { AppConfigService } from '../../../../config/app-config.service';
import { RegisterDto } from '../../application/dto/register.dto';
import { LoginDto } from '../../application/dto/login.dto';
import { VerifyEmailDto } from '../../application/dto/verify-email.dto';
import { ResendVerificationDto } from '../../application/dto/resend-verification.dto';
import { ForgotPasswordDto } from '../../application/dto/forgot-password.dto';
import { ResetPasswordDto } from '../../application/dto/reset-password.dto';
import { OAuthExchangeDto } from '../../application/dto/oauth-exchange.dto';
import {
  AccessTokenResponseDto,
  AuthResponseDto,
  MessageResponseDto,
  RegisterResponseDto,
} from '../../application/dto/auth-response.dto';
import { RegisterService } from '../../application/services/register.service';
import { LoginService } from '../../application/services/login.service';
import { RefreshService } from '../../application/services/refresh.service';
import { LogoutService } from '../../application/services/logout.service';
import { EmailVerificationService } from '../../application/services/email-verification.service';
import { PasswordResetService } from '../../application/services/password-reset.service';
import { GoogleOAuthLinkService } from '../../application/services/google-oauth-link.service';
import { OAuthExchangeService } from '../../application/services/oauth-exchange.service';
import { GoogleProfile } from '../../infrastructure/external/oauth/google-profile.type';
import { InvalidRefreshTokenException } from '../../domain/exceptions/invalid-refresh-token.exception';
import { getDeviceContext } from '../device-context.util';
import { setRefreshCookie, clearRefreshCookie } from '../auth-cookie.util';
import { REFRESH_COOKIE_NAME, AUTH_THROTTLE } from '../../auth.constants';

@ApiTags('auth')
@Throttle(AUTH_THROTTLE)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly registerService: RegisterService,
    private readonly loginService: LoginService,
    private readonly refreshService: RefreshService,
    private readonly logoutService: LogoutService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly passwordResetService: PasswordResetService,
    private readonly googleOAuthLinkService: GoogleOAuthLinkService,
    private readonly oauthExchangeService: OAuthExchangeService,
    private readonly appConfig: AppConfigService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({
    summary: 'Register a new student account and send a verification email',
  })
  @ApiResponse({ status: 201, type: RegisterResponseDto })
  @ApiResponse({ status: 409, description: 'Email already in use' })
  @HttpCode(HttpStatus.CREATED)
  register(@Body() dto: RegisterDto): Promise<RegisterResponseDto> {
    return this.registerService.register(dto);
  }

  @Public()
  @Post('login')
  @ApiOperation({
    summary:
      'Log in with email/password. Returns an access token; sets the refresh token as an httpOnly cookie.',
  })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const { response, refreshToken } = await this.loginService.login(
      dto,
      getDeviceContext(req),
    );
    setRefreshCookie(res, refreshToken, this.appConfig);
    return response;
  }

  @Public()
  @Post('refresh')
  @ApiOperation({
    summary:
      'Rotate the refresh token (from cookie) and issue a new access token',
  })
  @ApiResponse({ status: 200, type: AccessTokenResponseDto })
  @ApiResponse({
    status: 401,
    description:
      'Refresh token missing/invalid/expired, or reuse of an already-rotated token was detected (all sessions revoked)',
  })
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponseDto> {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as
      string | undefined;
    if (!rawRefreshToken) {
      throw new InvalidRefreshTokenException();
    }

    try {
      const { response, refreshToken } = await this.refreshService.refresh(
        rawRefreshToken,
        getDeviceContext(req),
      );
      setRefreshCookie(res, refreshToken, this.appConfig);
      return response;
    } catch (error) {
      // Invalid, expired, or reused — either way the client no longer holds
      // a usable refresh token, so the stale cookie is cleared regardless.
      clearRefreshCookie(res, this.appConfig);
      throw error;
    }
  }

  @Post('logout')
  @ApiOperation({
    summary: "Revoke the current device's token family and clear the cookie",
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: JwtPayload,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MessageResponseDto> {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as
      string | undefined;
    const result = await this.logoutService.logout(rawRefreshToken, user.sub);
    clearRefreshCookie(res, this.appConfig);
    return result;
  }

  @Post('logout-all')
  @ApiOperation({
    summary: 'Revoke every token family for the user, across all devices',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MessageResponseDto> {
    const result = await this.logoutService.logoutAll(user.sub);
    clearRefreshCookie(res, this.appConfig);
    return result;
  }

  @Public()
  @Get('google')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Redirects to the Google OAuth consent screen' })
  @ApiResponse({ status: 302, description: 'Redirect to Google' })
  googleAuth(): void {
    // AuthGuard('google') intercepts the request and issues the redirect;
    // this handler body never runs.
  }

  @Public()
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({
    summary:
      'Google OAuth callback: auto-links/creates the user, then redirects to FRONTEND_URL with a one-time exchange code',
  })
  @ApiResponse({
    status: 302,
    description: 'Redirect to FRONTEND_URL/auth/callback?code=...',
  })
  async googleAuthCallback(
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const profile = req.user as unknown as GoogleProfile;
    const user = await this.googleOAuthLinkService.linkOrCreate(profile);
    const code = await this.oauthExchangeService.createExchangeCode(user.id);
    res.redirect(`${this.appConfig.frontendUrl}/auth/callback?code=${code}`);
  }

  @Public()
  @Post('oauth/exchange')
  @ApiOperation({
    summary:
      'Exchanges the one-time code from the Google OAuth callback redirect for an access token + refresh cookie',
  })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({
    status: 401,
    description: 'Exchange code invalid, expired, or already used',
  })
  @HttpCode(HttpStatus.OK)
  async oauthExchange(
    @Body() dto: OAuthExchangeDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const { response, refreshToken } = await this.oauthExchangeService.exchange(
      dto.code,
      getDeviceContext(req),
    );
    setRefreshCookie(res, refreshToken, this.appConfig);
    return response;
  }

  @Public()
  @Post('verify-email')
  @ApiOperation({
    summary: 'Verify a user email using the token from the verification email',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Token invalid, expired, or already used',
  })
  @HttpCode(HttpStatus.OK)
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<MessageResponseDto> {
    return this.emailVerificationService.verifyEmail(dto);
  }

  @Public()
  @Post('resend-verification')
  @ApiOperation({
    summary:
      'Resend the verification email (no-op if already verified/unknown email)',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @HttpCode(HttpStatus.OK)
  resendVerification(
    @Body() dto: ResendVerificationDto,
  ): Promise<MessageResponseDto> {
    return this.emailVerificationService.resendVerification(dto);
  }

  @Public()
  @Post('forgot-password')
  @ApiOperation({
    summary:
      'Request a password reset email (always returns a generic message)',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<MessageResponseDto> {
    return this.passwordResetService.forgotPassword(dto);
  }

  @Public()
  @Post('reset-password')
  @ApiOperation({
    summary:
      'Reset the password using the token from the reset email; revokes all sessions',
  })
  @ApiResponse({ status: 200, type: MessageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Token invalid, expired, or already used',
  })
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto): Promise<MessageResponseDto> {
    return this.passwordResetService.resetPassword(dto);
  }
}
