import { Inject, Injectable, Logger } from '@nestjs/common';
import { Notification, NotificationType } from '@prisma/client';
import {
  type INotificationRepository,
  NOTIFICATION_REPOSITORY,
} from '../../domain/repositories/notification.repository.interface';
import {
  type IUserLookupRepository,
  USER_LOOKUP_REPOSITORY,
} from '../../domain/repositories/user-lookup.repository.interface';
import {
  type INotificationsRealtimeGateway,
  NOTIFICATIONS_REALTIME_GATEWAY,
} from '../../domain/gateways/notifications-realtime.gateway.interface';
import {
  type IMailerService,
  MAILER_SERVICE,
} from '../../infrastructure/external/mailer/mailer.interface';
import { notificationEmail } from '../../infrastructure/external/mailer/notification-email.template';
import { NotificationNotFoundException } from '../../domain/exceptions/notification-not-found.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { CursorPaginationQueryDto } from '../../../../common/base-classes/pagination-query.dto';
import { CursorPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';
import { ListNotificationsResponseDto } from '../dto/list-notifications-response.dto';
import { NotificationResponseDto } from '../dto/notification-response.dto';
import { toNotificationResponseDto } from '../mappers/notification.mapper';

export interface DispatchNotificationInput {
  /** Deterministic id from `notification-id.util.ts` — see that file's doc comment for why. */
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
}

/**
 * Central fan-out point every `application/events/*.consumer.ts` calls:
 * persists the `Notification` row (in-app), pushes it over the
 * `/notifications` WebSocket namespace, and best-effort emails it —
 * implementation-plan.md's Phase 11 scope ("email delivery, in-app
 * persistence, WebSocket push") applied uniformly to every consumed event.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @Inject(NOTIFICATION_REPOSITORY)
    private readonly notificationRepository: INotificationRepository,
    @Inject(USER_LOOKUP_REPOSITORY)
    private readonly userLookupRepository: IUserLookupRepository,
    @Inject(NOTIFICATIONS_REALTIME_GATEWAY)
    private readonly realtimeGateway: INotificationsRealtimeGateway,
    @Inject(MAILER_SERVICE) private readonly mailer: IMailerService,
  ) {}

  async dispatch(input: DispatchNotificationInput): Promise<void> {
    const { notification, created } = await this.notificationRepository.create({
      id: input.id,
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      metadata: input.metadata,
    });

    if (!created) {
      // Redelivery of an event this consumer already fully processed
      // (RabbitMQ at-least-once delivery, or this module's own bounded
      // retry) — the row already exists, so re-pushing/re-emailing would
      // duplicate delivery to the user. Idempotent no-op.
      this.logger.debug(
        `Notification ${notification.id} already dispatched, skipping delivery side-effects`,
      );
      return;
    }

    this.realtimeGateway.emitNotificationNew(input.userId, {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      metadata: notification.metadata as Record<string, unknown> | null,
    });

    await this.sendEmailBestEffort(notification);
  }

  async listForUser(
    userId: string,
    query: CursorPaginationQueryDto,
  ): Promise<ListNotificationsResponseDto> {
    const { data, nextCursor } = await this.notificationRepository.findByUser(
      userId,
      query.cursor,
      query.limit,
    );
    return new ListNotificationsResponseDto(
      data.map(toNotificationResponseDto),
      new CursorPaginationMetaDto(nextCursor),
    );
  }

  async markRead(id: string, userId: string): Promise<NotificationResponseDto> {
    const existing = await this.requireOwned(id, userId);
    if (existing.isRead) {
      return toNotificationResponseDto(existing);
    }
    const updated = await this.notificationRepository.markRead(id);
    return toNotificationResponseDto(updated);
  }

  async markAllRead(userId: string): Promise<number> {
    return this.notificationRepository.markAllRead(userId);
  }

  private async requireOwned(
    id: string,
    userId: string,
  ): Promise<Notification> {
    const notification = await this.notificationRepository.findById(id);
    if (!notification) {
      throw new NotificationNotFoundException();
    }
    if (notification.userId !== userId) {
      throw new OwnershipViolationException();
    }
    return notification;
  }

  private async sendEmailBestEffort(notification: Notification): Promise<void> {
    try {
      const recipient = await this.userLookupRepository.findRecipientById(
        notification.userId,
      );
      if (!recipient) {
        return;
      }
      await this.mailer.sendMail(
        notificationEmail(
          recipient.email,
          notification.title,
          notification.body,
        ),
      );
    } catch (error) {
      // Matches auth's EmailVerificationService/PasswordResetService: the
      // in-app row + WebSocket push are already delivered, so a transient
      // mail-provider failure must not fail (or retry) the whole event —
      // the notification is still visible in-app either way.
      this.logger.error(
        `Failed to email notification ${notification.id} to user ${notification.userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
