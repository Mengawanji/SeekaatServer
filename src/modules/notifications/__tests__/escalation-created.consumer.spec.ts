import { NotificationType } from '@prisma/client';
import {
  EscalationCreatedConsumer,
  EscalationCreatedPayload,
} from '../application/events/escalation-created.consumer';
import { NotificationService } from '../application/services/notification.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { ESCALATION_CREATED_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('EscalationCreatedConsumer', () => {
  let consumer: EscalationCreatedConsumer;
  let notificationService: jest.Mocked<NotificationService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const payload: EscalationCreatedPayload = {
    escalationId: 'escalation-1',
    messageId: 'message-1',
    courseId: 'course-1',
    instructorId: 'instructor-1',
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

    consumer = new EscalationCreatedConsumer(
      notificationService,
      eventPublisher,
      appConfig,
    );
  });

  it('dispatches a notification to the instructor', async () => {
    await consumer.handleEscalationCreated(payload);

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'instructor-1',
        type: NotificationType.AI_ESCALATION_CREATED,
        metadata: expect.objectContaining({ escalationId: 'escalation-1' }),
      }),
    );
  });

  it('schedules a bounded-backoff retry on failure', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleEscalationCreated({ ...payload, attempt: 1 });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: ESCALATION_CREATED_RETRY_ROUTING_KEY,
        ...payload,
        attempt: 2,
      },
      2000,
      ESCALATION_CREATED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleEscalationCreated({ ...payload, attempt: 3 });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalled();
  });
});
