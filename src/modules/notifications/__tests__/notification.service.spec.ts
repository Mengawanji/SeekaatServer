import { NotificationChannel, NotificationType } from '@prisma/client';
import { NotificationService } from '../application/services/notification.service';
import { INotificationRepository } from '../domain/repositories/notification.repository.interface';
import { IUserLookupRepository } from '../domain/repositories/user-lookup.repository.interface';
import { INotificationsRealtimeGateway } from '../domain/gateways/notifications-realtime.gateway.interface';
import { IMailerService } from '../infrastructure/external/mailer/mailer.interface';
import { NotificationNotFoundException } from '../domain/exceptions/notification-not-found.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('NotificationService', () => {
  let service: NotificationService;
  let notificationRepository: jest.Mocked<INotificationRepository>;
  let userLookupRepository: jest.Mocked<IUserLookupRepository>;
  let realtimeGateway: jest.Mocked<INotificationsRealtimeGateway>;
  let mailer: jest.Mocked<IMailerService>;

  const baseNotification = {
    id: 'notification-1',
    userId: 'user-1',
    type: NotificationType.CERTIFICATE_ISSUED,
    channel: NotificationChannel.IN_APP,
    title: 'Your certificate is ready',
    body: 'Congrats!',
    metadata: { courseId: 'course-1' },
    isRead: false,
    readAt: null,
    createdAt: new Date(),
  };

  beforeEach(() => {
    notificationRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findByUser: jest.fn(),
      markRead: jest.fn(),
      markAllRead: jest.fn(),
    };
    userLookupRepository = {
      findRecipientById: jest
        .fn()
        .mockResolvedValue({ email: 'user@example.com', firstName: 'Ada' }),
    };
    realtimeGateway = { emitNotificationNew: jest.fn() };
    mailer = { sendMail: jest.fn().mockResolvedValue(undefined) };

    service = new NotificationService(
      notificationRepository,
      userLookupRepository,
      realtimeGateway,
      mailer,
    );
  });

  describe('dispatch', () => {
    const input = {
      id: 'notification-1',
      userId: 'user-1',
      type: NotificationType.CERTIFICATE_ISSUED,
      title: 'Your certificate is ready',
      body: 'Congrats!',
      metadata: { courseId: 'course-1' },
    };

    it('persists, pushes over WebSocket, and emails on first delivery', async () => {
      notificationRepository.create.mockResolvedValue({
        notification: baseNotification,
        created: true,
      });

      await service.dispatch(input);

      expect(notificationRepository.create).toHaveBeenCalledWith({
        id: 'notification-1',
        userId: 'user-1',
        type: NotificationType.CERTIFICATE_ISSUED,
        title: 'Your certificate is ready',
        body: 'Congrats!',
        metadata: { courseId: 'course-1' },
      });
      expect(realtimeGateway.emitNotificationNew).toHaveBeenCalledWith(
        'user-1',
        {
          id: 'notification-1',
          type: NotificationType.CERTIFICATE_ISSUED,
          title: 'Your certificate is ready',
          body: 'Congrats!',
          metadata: { courseId: 'course-1' },
        },
      );
      expect(mailer.sendMail).toHaveBeenCalledWith({
        to: 'user@example.com',
        subject: 'Your certificate is ready',
        text: 'Congrats!',
        html: '<p>Congrats!</p>',
      });
    });

    it('is a no-op for push/email when the event was already dispatched (idempotent redelivery)', async () => {
      notificationRepository.create.mockResolvedValue({
        notification: baseNotification,
        created: false,
      });

      await service.dispatch(input);

      expect(realtimeGateway.emitNotificationNew).not.toHaveBeenCalled();
      expect(mailer.sendMail).not.toHaveBeenCalled();
    });

    it('does not throw when the recipient no longer exists', async () => {
      notificationRepository.create.mockResolvedValue({
        notification: baseNotification,
        created: true,
      });
      userLookupRepository.findRecipientById.mockResolvedValue(null);

      await expect(service.dispatch(input)).resolves.toBeUndefined();
      expect(mailer.sendMail).not.toHaveBeenCalled();
      expect(realtimeGateway.emitNotificationNew).toHaveBeenCalled();
    });

    it('swallows a transient mail-provider failure without failing the dispatch', async () => {
      notificationRepository.create.mockResolvedValue({
        notification: baseNotification,
        created: true,
      });
      mailer.sendMail.mockRejectedValue(new Error('SMTP down'));

      await expect(service.dispatch(input)).resolves.toBeUndefined();
      expect(realtimeGateway.emitNotificationNew).toHaveBeenCalled();
    });
  });

  describe('listForUser', () => {
    it('returns a cursor-paginated response', async () => {
      notificationRepository.findByUser.mockResolvedValue({
        data: [baseNotification],
        nextCursor: null,
      });

      const result = await service.listForUser('user-1', { limit: 20 });

      expect(notificationRepository.findByUser).toHaveBeenCalledWith(
        'user-1',
        undefined,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta.nextCursor).toBeNull();
    });
  });

  describe('markRead', () => {
    it('throws NotificationNotFoundException when the notification does not exist', async () => {
      notificationRepository.findById.mockResolvedValue(null);

      await expect(service.markRead('missing', 'user-1')).rejects.toThrow(
        NotificationNotFoundException,
      );
      expect(notificationRepository.markRead).not.toHaveBeenCalled();
    });

    it('throws OwnershipViolationException when the caller does not own it', async () => {
      notificationRepository.findById.mockResolvedValue(baseNotification);

      await expect(
        service.markRead('notification-1', 'someone-else'),
      ).rejects.toThrow(OwnershipViolationException);
      expect(notificationRepository.markRead).not.toHaveBeenCalled();
    });

    it('marks the owned notification read', async () => {
      notificationRepository.findById.mockResolvedValue(baseNotification);
      notificationRepository.markRead.mockResolvedValue({
        ...baseNotification,
        isRead: true,
        readAt: new Date(),
      });

      const result = await service.markRead('notification-1', 'user-1');

      expect(notificationRepository.markRead).toHaveBeenCalledWith(
        'notification-1',
      );
      expect(result.isRead).toBe(true);
    });

    it('is a no-op (does not re-write) when already read', async () => {
      notificationRepository.findById.mockResolvedValue({
        ...baseNotification,
        isRead: true,
        readAt: new Date(),
      });

      const result = await service.markRead('notification-1', 'user-1');

      expect(notificationRepository.markRead).not.toHaveBeenCalled();
      expect(result.isRead).toBe(true);
    });
  });

  describe('markAllRead', () => {
    it('delegates to the repository and returns the updated count', async () => {
      notificationRepository.markAllRead.mockResolvedValue(3);

      const count = await service.markAllRead('user-1');

      expect(notificationRepository.markAllRead).toHaveBeenCalledWith('user-1');
      expect(count).toBe(3);
    });
  });
});
