import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  COURSE_PUBLISH_DECIDED_NOTIFICATIONS_QUEUE,
  COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY,
  COURSE_PUBLISH_DECIDED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

/**
 * Consumer-side payload shape for `CoursePublishDecidedEvent` (published by
 * `courses`). This module binds its own separate queue against the same
 * routing key `ai`'s `CoursePublishedConsumer` is bound to — see
 * `ESCALATION_ANSWERED_NOTIFICATIONS_QUEUE`'s doc comment in
 * rabbitmq.constants.ts for why that's safe (topic-exchange fanout, both
 * consumers idempotent).
 */
export interface CoursePublishDecidedNotificationPayload extends RetryableConsumerPayload {
  courseId: string;
  instructorId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
}

@Injectable()
export class CoursePublishDecidedConsumer {
  private readonly logger = new Logger(CoursePublishDecidedConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: COURSE_PUBLISH_DECIDED_ROUTING_KEY,
    queue: COURSE_PUBLISH_DECIDED_NOTIFICATIONS_QUEUE,
  })
  async handleCoursePublishDecided(
    payload: CoursePublishDecidedNotificationPayload,
  ): Promise<void> {
    try {
      const approved = payload.decision === 'APPROVED';
      await this.notificationService.dispatch({
        id: deterministicNotificationId([
          'COURSE_PUBLISH_DECIDED',
          payload.courseId,
        ]),
        userId: payload.instructorId,
        type: NotificationType.COURSE_PUBLISHED,
        title: approved
          ? 'Your course was published'
          : 'Your course submission was rejected',
        body: approved
          ? 'Your course is now live on SEEKAAT and visible to students.'
          : payload.reason
            ? `Your course submission needs changes. Reason: ${payload.reason}`
            : 'Your course submission needs changes.',
        metadata: { courseId: payload.courseId, decision: payload.decision },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Course publish notification for ${payload.courseId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: COURSE_PUBLISH_DECIDED_ROUTING_KEY,
        retryRoutingKey: COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY,
      });
    }
  }
}
