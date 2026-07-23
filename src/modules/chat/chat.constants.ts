/**
 * `@WebSocketGateway()`'s options are evaluated at class-definition time,
 * before Nest's DI/`AppConfigService` exists — the same narrow, deliberate
 * exception to "never read `process.env` directly" (coding-standards.md §7)
 * already taken by `auth.constants.ts`'s `AUTH_THROTTLE` for the identical
 * reason. Never wildcarded (coding-standards.md §5's CORS rule applies here
 * too, not just to the main Express app).
 */
export const CHAT_NAMESPACE = '/chat';

export function getChatCorsOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim());
}
