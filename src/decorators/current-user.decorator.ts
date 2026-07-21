import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthenticatedRequest } from '../common/types/authenticated-request.type';
import { JwtPayload } from '../common/types/jwt-payload.type';

/** Injects the decoded JWT payload JwtAuthGuard attached to the request. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.user;
  },
);
