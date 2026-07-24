import { Injectable } from '@nestjs/common';
import { Notification, NotificationChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreateNotificationInput,
  CreateNotificationResult,
  INotificationRepository,
  PaginatedNotifications,
} from '../../domain/repositories/notification.repository.interface';

@Injectable()
export class NotificationRepository implements INotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: CreateNotificationInput,
  ): Promise<CreateNotificationResult> {
    try {
      const notification = await this.prisma.notification.create({
        data: {
          id: input.id,
          userId: input.userId,
          type: input.type,
          // Every notification in this app is delivered in-app + pushed +
          // (best-effort) emailed simultaneously (implementation-plan.md's
          // Phase 11 scope) — there is no per-channel opt-in/read state, so
          // `channel` always records `IN_APP`, the row the `GET
          // /notifications` feed and `PATCH .../read` operate on.
          // `EMAIL`/`WEBSOCKET` remain reserved, unused enum values, same as
          // `NotificationType`'s `ENROLLMENT_CONFIRMED`/`PURCHASE_RECEIPT`/
          // `REVIEW_RECEIVED` (no publisher exists yet for those either).
          channel: NotificationChannel.IN_APP,
          title: input.title,
          body: input.body,
          metadata: input.metadata as Prisma.InputJsonValue,
        },
      });
      return { notification, created: true };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.notification.findUniqueOrThrow({
          where: { id: input.id },
        });
        return { notification: existing, created: false };
      }
      throw error;
    }
  }

  findById(id: string): Promise<Notification | null> {
    return this.prisma.notification.findUnique({ where: { id } });
  }

  async findByUser(
    userId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedNotifications> {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });

    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? data[data.length - 1].id : null;

    return { data, nextCursor };
  }

  markRead(id: string): Promise<Notification> {
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllRead(userId: string): Promise<number> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return count;
  }
}
