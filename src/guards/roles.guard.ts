import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Role check only — resource-level ownership (e.g. an instructor editing only
 * their own course) is enforced in the application service layer, not here
 * (architecture.md §5). Must run after JwtAuthGuard so request.user exists.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // See `JwtAuthGuard`'s identical clause: also registered globally, also
    // reached by non-HTTP entry points (e.g. RabbitMQ `@RabbitSubscribe`
    // handlers) that carry no `@Roles()`-checkable request.
    if (context.getType() !== 'http') {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    return !!request.user && requiredRoles.includes(request.user.role);
  }
}
