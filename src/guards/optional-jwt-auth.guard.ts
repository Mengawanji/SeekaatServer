import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AppConfigService } from '../config/app-config.service';
import { JwtPayload } from '../common/types/jwt-payload.type';
import { extractBearerToken } from '../utils/extract-bearer-token.util';

/**
 * For `🌐` routes that change behavior when a caller happens to be
 * authenticated (e.g. `GET /courses/:slug` revealing a non-published course
 * to its owning instructor/admin). Always allows the request through; if a
 * valid bearer token is present it attaches `request.user`, otherwise (no
 * token, or an invalid/expired one) it leaves the request anonymous rather
 * than rejecting it — unlike `JwtAuthGuard`, a bad token here is not an
 * error. Routes using this guard must also carry `@Public()` so the global
 * `JwtAuthGuard` doesn't reject anonymous callers first.
 */
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly appConfig: AppConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const token = extractBearerToken(request);
    if (!token) {
      return true;
    }

    try {
      request.user = this.jwtService.verify<JwtPayload>(token, {
        secret: this.appConfig.jwt.accessSecret,
      });
    } catch {
      // Invalid/expired token on an optionally-authenticated route: treat
      // the caller as anonymous rather than rejecting the request.
    }
    return true;
  }
}
