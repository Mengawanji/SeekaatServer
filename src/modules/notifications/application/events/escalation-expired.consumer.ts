import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  ESCALATION_EXPIRED_QUEUE,
  ESCALATION_EXPIRED_RETRY_ROUTING_KEY,
  ESCALATION_EXPIRED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

/** Consumer-side payload shape for `EscalationExpiredEvent` (published by `chat`'s `jobs/escalation-sweep`). */
export interface EscalationExpiredPayload extends RetryableConsumerPayload {
  escalationId: string;
  studentId: string;
  courseId: string;
}

@Injectable()
export class EscalationExpiredConsumer {
  private readonly logger = new Logger(EscalationExpiredConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: ESCALATION_EXPIRED_ROUTING_KEY,
    queue: ESCALATION_EXPIRED_QUEUE,
  })
  async handleEscalationExpired(
    payload: EscalationExpiredPayload,
  ): Promise<void> {
    try {
      await this.notificationService.dispatch({
        id: deterministicNotificationId([
          'ESCALATION_EXPIRED',
          payload.escalationId,
        ]),
        userId: payload.studentId,
        type: NotificationType.AI_ESCALATION_EXPIRED,
        title: 'Your question expired without an answer',
        body: 'Your instructor did not answer your escalated question within 7 days. You can ask again from the course chat.',
        metadata: {
          escalationId: payload.escalationId,
          courseId: payload.courseId,
        },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Escalation expired notification for ${payload.escalationId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: ESCALATION_EXPIRED_ROUTING_KEY,
        retryRoutingKey: ESCALATION_EXPIRED_RETRY_ROUTING_KEY,
      });
    }
  }
}
