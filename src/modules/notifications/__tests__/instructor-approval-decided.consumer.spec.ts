import { NotificationType } from '@prisma/client';
import {
  InstructorApprovalDecidedConsumer,
  InstructorApprovalDecidedPayload,
} from '../application/events/instructor-approval-decided.consumer';
import { NotificationService } from '../application/services/notification.service';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { AppConfigService } from '../../../config/app-config.service';
import { INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY } from '../../../queues/config/rabbitmq.constants';

describe('InstructorApprovalDecidedConsumer', () => {
  let consumer: InstructorApprovalDecidedConsumer;
  let notificationService: jest.Mocked<NotificationService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let appConfig: AppConfigService;

  const approvedPayload: InstructorApprovalDecidedPayload = {
    instructorProfileId: 'profile-1',
    applicantUserId: 'user-1',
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

    consumer = new InstructorApprovalDecidedConsumer(
      notificationService,
      eventPublisher,
      appConfig,
    );
  });

  it('dispatches an approval notification to the applicant', async () => {
    await consumer.handleInstructorApprovalDecided(approvedPayload);

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: NotificationType.INSTRUCTOR_APPROVAL_DECISION,
        title: expect.stringContaining('approved'),
      }),
    );
  });

  it('includes the rejection reason in the body for a REJECTED decision', async () => {
    await consumer.handleInstructorApprovalDecided({
      ...approvedPayload,
      decision: 'REJECTED',
      reason: 'Incomplete credentials',
    });

    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('not approved'),
        body: expect.stringContaining('Incomplete credentials'),
      }),
    );
  });

  it('produces the same deterministic notification id for the same instructorProfileId', async () => {
    await consumer.handleInstructorApprovalDecided(approvedPayload);
    await consumer.handleInstructorApprovalDecided(approvedPayload);

    const firstId = notificationService.dispatch.mock.calls[0][0].id;
    const secondId = notificationService.dispatch.mock.calls[1][0].id;
    expect(firstId).toBe(secondId);
  });

  it('schedules a bounded-backoff retry with an incremented attempt counter on failure', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleInstructorApprovalDecided({
      ...approvedPayload,
      attempt: 1,
    });

    expect(eventPublisher.publishToDeadLetter).not.toHaveBeenCalled();
    expect(eventPublisher.publishWithDelay).toHaveBeenCalledWith(
      {
        routingKey: INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY,
        ...approvedPayload,
        attempt: 2,
      },
      2000,
      INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY,
    );
  });

  it('routes to the DLQ once attempts are exhausted', async () => {
    notificationService.dispatch.mockRejectedValue(new Error('DB down'));

    await consumer.handleInstructorApprovalDecided({
      ...approvedPayload,
      attempt: 3,
    });

    expect(eventPublisher.publishWithDelay).not.toHaveBeenCalled();
    expect(eventPublisher.publishToDeadLetter).toHaveBeenCalled();
  });
});
