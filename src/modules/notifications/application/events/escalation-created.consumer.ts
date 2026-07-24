import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  ESCALATION_CREATED_QUEUE,
  ESCALATION_CREATED_RETRY_ROUTING_KEY,
  ESCALATION_CREATED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

/** Consumer-side payload shape for `EscalationCreatedEvent` (published by `chat`). */
export interface EscalationCreatedPayload extends RetryableConsumerPayload {
  escalationId: string;
  messageId: string;
  courseId: string;
  instructorId: string;
}

@Injectable()
export class EscalationCreatedConsumer {
  private readonly logger = new Logger(EscalationCreatedConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: ESCALATION_CREATED_ROUTING_KEY,
    queue: ESCALATION_CREATED_QUEUE,
  })
  async handleEscalationCreated(
    payload: EscalationCreatedPayload,
  ): Promise<void> {
    try {
      await this.notificationService.dispatch({
        id: deterministicNotificationId([
          'ESCALATION_CREATED',
          payload.escalationId,
        ]),
        userId: payload.instructorId,
        type: NotificationType.AI_ESCALATION_CREATED,
        title: 'A student question needs your attention',
        body: 'A student question in one of your courses could not be answered automatically and was escalated to you.',
        metadata: {
          escalationId: payload.escalationId,
          courseId: payload.courseId,
          messageId: payload.messageId,
        },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Escalation created notification for ${payload.escalationId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: ESCALATION_CREATED_ROUTING_KEY,
        retryRoutingKey: ESCALATION_CREATED_RETRY_ROUTING_KEY,
      });
    }
  }
}
