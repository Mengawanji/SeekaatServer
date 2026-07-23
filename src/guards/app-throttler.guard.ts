import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Thin subclass of `@nestjs/throttler`'s base guard, overriding its
 * documented `shouldSkip` extension point to bypass non-HTTP execution
 * contexts. Registered globally via `APP_GUARD` (app.module.ts), the base
 * guard's `canActivate` otherwise calls `context.switchToHttp().getRequest()`
 * unconditionally — which crashes when Nest routes a non-HTTP entry point
 * through it, notably `@golevelup/nestjs-rabbitmq`'s `@RabbitSubscribe`
 * message handlers (e.g. `students`' `PurchaseCompletedConsumer`, run
 * in-process per coding-standards.md §10). Same rationale as `JwtAuthGuard`'s
 * and `RolesGuard`'s identical `getType() !== 'http'` clause.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override shouldSkip(context: ExecutionContext): Promise<boolean> {
    return Promise.resolve(context.getType() !== 'http');
  }
}
