import { NotificationType } from '@prisma/client';
import {
  EnrollmentCompletedConsumer,
  EnrollmentCompletedPayload,
} from '../application/events/enrollment-completed.consumer';
import { NotificationService } from '../application/services/notification.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('EnrollmentCompletedConsumer', () => {
  let consumer: EnrollmentCompletedConsumer;
  let notificationService: jest.Mocked<NotificationService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const payload: EnrollmentCompletedPayload = {
    enrollmentId: 'enrollment-1',
    studentId: 'student-1',
    courseId: 'course-1',
    certificateId: 'certificate-1',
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

    consumer = new EnrollmentCompletedConsumer(
      notificationService,
      eventPublisher,
      appConfig,
    );
  });

  it('dispatches a certificate-issued notification to the student', async () => {
    await consumer.handleEnrollmentCompleted(payload);

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'student-1',
        type: NotificationType.CERTIFICATE_ISSUED,
        metadata: expect.objectContaining({ certificateId: 'certificate-1' }),
      }),
    );
  });

  it('keys the deterministic id on certificateId, not enrollmentId', async () => {
    await consumer.handleEnrollmentCompleted(payload);
    await consumer.handleEnrollmentCompleted({
      ...payload,
      enrollmentId: 'a-different-enrollment-id',
    });

    const firstId = notificationService.dispatch.mock.calls[0][0].id;
    const secondId = notificationService.dispatch.mock.calls[1][0].id;
    expect(firstId).toBe(secondId);
  });

  it('schedules a bounded-backoff retry on failure', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleEnrollmentCompleted({ ...payload, attempt: 1 });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY,
        ...payload,
        attempt: 2,
      },
      2000,
      ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleEnrollmentCompleted({ ...payload, attempt: 3 });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalled();
  });
});
