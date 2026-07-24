import { NotificationType } from '@prisma/client';
import {
  RefundDecidedConsumer,
  RefundDecidedPayload,
} from '../application/events/refund-decided.consumer';
import { NotificationService } from '../application/services/notification.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { REFUND_DECIDED_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('RefundDecidedConsumer', () => {
  let consumer: RefundDecidedConsumer;
  let notificationService: jest.Mocked<NotificationService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const approvedPayload: RefundDecidedPayload = {
    refundId: 'refund-1',
    purchaseId: 'purchase-1',
    studentId: 'student-1',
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

    consumer = new RefundDecidedConsumer(
      notificationService,
      eventPublisher,
      appConfig,
    );
  });

  it('dispatches an approval notification to the student', async () => {
    await consumer.handleRefundDecided(approvedPayload);

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'student-1',
        type: NotificationType.REFUND_PROCESSED,
        title: expect.stringContaining('approved'),
      }),
    );
  });

  it('includes the rejection reason in the body for a REJECTED decision', async () => {
    await consumer.handleRefundDecided({
      ...approvedPayload,
      decision: 'REJECTED',
      reason: 'Outside refund window',
    });

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('declined'),
        body: expect.stringContaining('Outside refund window'),
      }),
    );
  });

  it('schedules a bounded-backoff retry on failure', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleRefundDecided({ ...approvedPayload, attempt: 1 });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: REFUND_DECIDED_RETRY_ROUTING_KEY,
        ...approvedPayload,
        attempt: 2,
      },
      2000,
      REFUND_DECIDED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleRefundDecided({ ...approvedPayload, attempt: 3 });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalled();
  });
});
