import { NotificationType } from '@prisma/client';
import {
  CoursePublishDecidedConsumer,
  CoursePublishDecidedNotificationPayload,
} from '../application/events/course-publish-decided.consumer';
import { NotificationService } from '../application/services/notification.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('CoursePublishDecidedConsumer', () => {
  let consumer: CoursePublishDecidedConsumer;
  let notificationService: jest.Mocked<NotificationService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const approvedPayload: CoursePublishDecidedNotificationPayload = {
    courseId: 'course-1',
    instructorId: 'instructor-1',
    decision: 'APPROVED',
  };

  beforeEach(() => {
    notificationService = {
      dispatch: jest.fn(),
    } as unknown as jest.Mocked<NotificationService>;
    eventPublisher = {
      publish: jest.fn(),
      publishWithDelay: jest.fn(),
      publishToDeadLetter: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;
    appConfig = {
      notifications: { maxAttempts: 3, retryBaseDelayMs: 2000 },
    } as unknown as AppConfigService;

    consumer = new CoursePublishDecidedConsumer(
      notificationService,
      eventPublisher,
      appConfig,
    );
  });

  it('dispatches a published notification to the instructor on APPROVED', async () => {
    await consumer.handleCoursePublishDecided(approvedPayload);

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'instructor-1',
        type: NotificationType.COURSE_PUBLISHED,
        title: expect.stringContaining('published'),
      }),
    );
  });

  it('includes the rejection reason in the body for a REJECTED decision', async () => {
    await consumer.handleCoursePublishDecided({
      ...approvedPayload,
      decision: 'REJECTED',
      reason: 'Missing intro lesson',
    });

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('rejected'),
        body: expect.stringContaining('Missing intro lesson'),
      }),
    );
  });

  it('schedules a bounded-backoff retry on failure', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleCoursePublishDecided({
      ...approvedPayload,
      attempt: 1,
    });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY,
        ...approvedPayload,
        attempt: 2,
      },
      2000,
      COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleCoursePublishDecided({
      ...approvedPayload,
      attempt: 3,
    });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalled();
  });
});
