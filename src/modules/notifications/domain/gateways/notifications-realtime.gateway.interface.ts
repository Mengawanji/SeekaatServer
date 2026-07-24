export const NOTIFICATIONS_REALTIME_GATEWAY = Symbol(
  'NOTIFICATIONS_REALTIME_GATEWAY',
);

export interface NotificationPushPayload {
  id: string;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown> | null;
}

/**
 * Port the application layer depends on to push a `/notifications` WebSocket
 * event to a specific user — same "small port interface, presentation
 * implements it" shape as `chat`'s `IChatRealtimeGateway`. Implemented by
 * `NotificationsGateway`, registered via `useExisting` so both resolve to
 * the same instance.
 */
export interface INotificationsRealtimeGateway {
  /** `Server → Client` event `notification:new` — api-spec.md's `/notifications` WebSocket table. */
  emitNotificationNew(
    userId: string,
    notification: NotificationPushPayload,
  ): void;
}
