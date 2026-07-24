import { NotificationType } from '@prisma/client';
import {
  EscalationAnsweredConsumer,
  EscalationAnsweredNotificationPayload,
} from '../application/events/escalation-answered.consumer';
import { NotificationService } from '../application/services/notification.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('EscalationAnsweredConsumer', () => {
  let consumer: EscalationAnsweredConsumer;
  let notificationService: jest.Mocked<NotificationService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const payload: EscalationAnsweredNotificationPayload = {
    escalationId: 'escalation-1',
    messageId: 'message-1',
    courseId: 'course-1',
    studentId: 'student-1',
    instructorAnswer: 'A closure captures variables from its enclosing scope.',
    lessonId: 'lesson-1',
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

    consumer = new EscalationAnsweredConsumer(
      notificationService,
      eventPublisher,
      appConfig,
    );
  });

  it('dispatches a notification to the student quoting the instructor answer', async () => {
    await consumer.handleEscalationAnswered(payload);

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'student-1',
        type: NotificationType.AI_ESCALATION_ANSWERED,
        body: expect.stringContaining(
          'A closure captures variables from its enclosing scope.',
        ),
      }),
    );
  });

  it('truncates a very long instructor answer', async () => {
    await consumer.handleEscalationAnswered({
      ...payload,
      instructorAnswer: 'x'.repeat(600),
    });

    const dispatched = notificationService.dispatch.mock.calls[0][0];
    expect(dispatched.body.length).toBeLessThan(600);
    expect(dispatched.body).toContain('…');
  });

  it('schedules a bounded-backoff retry on failure', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleEscalationAnswered({ ...payload, attempt: 1 });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY,
        ...payload,
        attempt: 2,
      },
      2000,
      ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleEscalationAnswered({ ...payload, attempt: 3 });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalled();
  });
});
