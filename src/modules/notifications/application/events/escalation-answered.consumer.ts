import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  ESCALATION_ANSWERED_NOTIFICATIONS_QUEUE,
  ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY,
  ESCALATION_ANSWERED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

const ANSWER_PREVIEW_MAX_CHARS = 500;

/**
 * Consumer-side payload shape for `EscalationAnsweredEvent` (published by
 * `chat`). This module binds its own separate queue against the same
 * routing key `ai`'s `EscalationAnsweredConsumer` is bound to — see
 * `ESCALATION_ANSWERED_NOTIFICATIONS_QUEUE`'s doc comment in
 * rabbitmq.constants.ts.
 */
export interface EscalationAnsweredNotificationPayload extends RetryableConsumerPayload {
  escalationId: string;
  messageId: string;
  courseId: string;
  studentId: string;
  instructorAnswer: string;
  lessonId: string | null;
}

@Injectable()
export class EscalationAnsweredConsumer {
  private readonly logger = new Logger(EscalationAnsweredConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: ESCALATION_ANSWERED_ROUTING_KEY,
    queue: ESCALATION_ANSWERED_NOTIFICATIONS_QUEUE,
  })
  async handleEscalationAnswered(
    payload: EscalationAnsweredNotificationPayload,
  ): Promise<void> {
    try {
      const answer =
        payload.instructorAnswer.length > ANSWER_PREVIEW_MAX_CHARS
          ? `${payload.instructorAnswer.slice(0, ANSWER_PREVIEW_MAX_CHARS)}…`
          : payload.instructorAnswer;
      await this.notificationService.dispatch({
        id: deterministicNotificationId([
          'ESCALATION_ANSWERED',
          payload.escalationId,
        ]),
        userId: payload.studentId,
        type: NotificationType.AI_ESCALATION_ANSWERED,
        title: 'Your instructor answered your question',
        body: `Your instructor replied: "${answer}"`,
        metadata: {
          escalationId: payload.escalationId,
          courseId: payload.courseId,
          lessonId: payload.lessonId,
        },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Escalation answered notification for ${payload.escalationId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: ESCALATION_ANSWERED_ROUTING_KEY,
        retryRoutingKey: ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY,
      });
    }
  }
}
