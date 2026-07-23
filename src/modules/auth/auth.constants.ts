/** httpOnly refresh cookie — architecture.md §5: SameSite=Strict, scoped to auth routes only. */
export const REFRESH_COOKIE_NAME = 'refresh_token';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/** Email-verification / password-reset single-use token lifetimes. */
export const EMAIL_VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h
export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1h

/** One-time Google OAuth exchange code, held in Redis between the callback redirect and POST /auth/oauth/exchange. */
export const OAUTH_EXCHANGE_CODE_TTL_SECONDS = 60;
export const OAUTH_EXCHANGE_REDIS_PREFIX = 'auth:oauth-exchange:';

/**
 * Rate limiting: every /auth/* route uses the strict tier (api-spec.md's
 * "Rate limiting tiers"). This `@Throttle()` value is a per-route override
 * evaluated at class-definition time (before Nest's DI/ConfigService
 * exists), so it can't go through `AppConfigService` like other env reads
 * (coding-standards.md §7) — reading `NODE_ENV` directly here is a narrow,
 * deliberate exception. Without it, e2e suites hitting real `/auth/*`
 * endpoints many times per run would trip the real 10-req/60s brute-force
 * limit on their own legitimate traffic, sharing one Redis-backed counter
 * across every spec file. Production/development keep the real limit.
 */
export const AUTH_THROTTLE = {
  strict: {
    limit: process.env.NODE_ENV === 'test' ? 10_000 : 10,
    ttl: 60_000,
  },
};
