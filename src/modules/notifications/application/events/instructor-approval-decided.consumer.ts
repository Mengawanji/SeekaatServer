import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  EVENTS_EXCHANGE,
  INSTRUCTOR_APPROVAL_DECIDED_QUEUE,
  INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY,
  INSTRUCTOR_APPROVAL_DECIDED_ROUTING_KEY,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

/**
 * Consumer-side payload shape for `InstructorApprovalDecidedEvent`
 * (published by `instructors`). Standalone interface rather than an import
 * of the publisher's event class — same reasoning as
 * `LessonContentUpdatedPayload` in `jobs/embedding-worker`: this module only
 * needs the payload shape to deserialize, not the publisher's class.
 */
export interface InstructorApprovalDecidedPayload extends RetryableConsumerPayload {
  instructorProfileId: string;
  applicantUserId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
}

@Injectable()
export class InstructorApprovalDecidedConsumer {
  private readonly logger = new Logger(InstructorApprovalDecidedConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: INSTRUCTOR_APPROVAL_DECIDED_ROUTING_KEY,
    queue: INSTRUCTOR_APPROVAL_DECIDED_QUEUE,
  })
  async handleInstructorApprovalDecided(
    payload: InstructorApprovalDecidedPayload,
  ): Promise<void> {
    try {
      const approved = payload.decision === 'APPROVED';
      await this.notificationService.dispatch({
        id: deterministicNotificationId([
          'INSTRUCTOR_APPROVAL_DECIDED',
          payload.instructorProfileId,
        ]),
        userId: payload.applicantUserId,
        type: NotificationType.INSTRUCTOR_APPROVAL_DECISION,
        title: approved
          ? 'Your instructor application was approved'
          : 'Your instructor application was not approved',
        body: approved
          ? 'Congratulations! You can now create and publish courses on SEEKAAT.'
          : payload.reason
            ? `Your application was not approved. Reason: ${payload.reason}`
            : 'Your application was not approved.',
        metadata: {
          instructorProfileId: payload.instructorProfileId,
          decision: payload.decision,
        },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Instructor approval notification for ${payload.instructorProfileId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: INSTRUCTOR_APPROVAL_DECIDED_ROUTING_KEY,
        retryRoutingKey: INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY,
      });
    }
  }
}
