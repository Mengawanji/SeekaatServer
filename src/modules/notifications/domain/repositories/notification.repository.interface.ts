import { Notification, NotificationType } from '@prisma/client';

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');

export interface CreateNotificationInput {
  /** Deterministic id (see `notification-id.util.ts`) — the idempotency key for at-least-once event redelivery. */
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}

export interface CreateNotificationResult {
  notification: Notification;
  /** `false` when `id` already existed — the caller (application/events/*.consumer.ts) must not re-push/re-email on a redelivered event. */
  created: boolean;
}

export interface PaginatedNotifications {
  data: Notification[];
  nextCursor: string | null;
}

export interface INotificationRepository {
  /** Idempotent on `id`: a redelivered event resolves to the existing row instead of throwing or duplicating (mirrors `EnrollmentRepository.createFromPurchase`'s P2002-catch pattern). */
  create(input: CreateNotificationInput): Promise<CreateNotificationResult>;

  /** Used by the service to distinguish "not found" (404) from "not owned" (403) before calling `markRead`. */
  findById(id: string): Promise<Notification | null>;

  findByUser(
    userId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedNotifications>;

  /** Caller has already verified ownership via `findById`. */
  markRead(id: string): Promise<Notification>;

  /** Returns the number of rows marked read. */
  markAllRead(userId: string): Promise<number>;
}
