import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AppConfigService } from '../config/app-config.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { JwtPayload } from '../common/types/jwt-payload.type';
import { extractBearerToken } from '../utils/extract-bearer-token.util';

/**
 * Verifies the access token from the `Authorization: Bearer` header.
 * Full Passport strategy wiring (refresh rotation, family revocation) lands
 * with the `auth` module (Phase 1) — this guard only needs to verify and
 * decode, which is stable regardless of how a token was issued.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly appConfig: AppConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    // Registered globally via `APP_GUARD` (app.module.ts), so it also
    // intercepts non-HTTP entry points Nest recognizes — notably
    // `@golevelup/nestjs-rabbitmq`'s `@RabbitSubscribe` message handlers
    // (e.g. `students`' `PurchaseCompletedConsumer`, in-process per
    // coding-standards.md §10, not the separate worker process). Those have
    // no HTTP request/`Authorization` header to check; the message already
    // arrived over our own trusted RabbitMQ broker, not from an external
    // client, so it's treated the same as a `@Public()` HTTP route.
    // `LoggingInterceptor` already establishes this exact `getType()` guard
    // clause for the identical reason.
    if (context.getType() !== 'http') {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    try {
      const payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.appConfig.jwt.accessSecret,
      });
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}
