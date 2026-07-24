/**
 * `@WebSocketGateway()`'s options are evaluated at class-definition time,
 * before Nest's DI/`AppConfigService` exists — same narrow, deliberate
 * exception to "never read `process.env` directly" (coding-standards.md §7)
 * already taken by `chat`'s `chat.constants.ts`. Never wildcarded
 * (coding-standards.md §5's CORS rule applies here too).
 */
export const NOTIFICATIONS_NAMESPACE = '/notifications';

export function getNotificationsCorsOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim());
}

export function notificationsRoomName(userId: string): string {
  return `user:${userId}`;
}
