export const MESSAGE_SEND_RATE_LIMITER = Symbol('MESSAGE_SEND_RATE_LIMITER');

/**
 * api-spec.md's rate limiting tiers: "Strict: /auth/*, /chat message-send
 * (WebSocket)". `@nestjs/throttler`'s guard is HTTP-shaped (unconditionally
 * calls `context.switchToHttp()`), so it can't cover a `@SubscribeMessage()`
 * handler directly — this is a small, dedicated Redis-backed counter
 * instead, using the same shared `REDIS_CLIENT` the throttler store itself
 * uses.
 */
export interface IMessageSendRateLimiter {
  /** True if `userId` is still under the strict-tier limit for this window; increments the counter as a side effect. */
  isAllowed(userId: string): Promise<boolean>;
}
