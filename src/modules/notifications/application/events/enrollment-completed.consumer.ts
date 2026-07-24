import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  ENROLLMENT_COMPLETED_QUEUE,
  ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY,
  ENROLLMENT_COMPLETED_ROUTING_KEY,
  EVENTS_EXCHANGE,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

/** Consumer-side payload shape for `EnrollmentCompletedEvent` (published by `students`). */
export interface EnrollmentCompletedPayload extends RetryableConsumerPayload {
  enrollmentId: string;
  studentId: string;
  courseId: string;
  certificateId: string;
}

@Injectable()
export class EnrollmentCompletedConsumer {
  private readonly logger = new Logger(EnrollmentCompletedConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: ENROLLMENT_COMPLETED_ROUTING_KEY,
    queue: ENROLLMENT_COMPLETED_QUEUE,
  })
  async handleEnrollmentCompleted(
    payload: EnrollmentCompletedPayload,
  ): Promise<void> {
    try {
      await this.notificationService.dispatch({
        id: deterministicNotificationId([
          'ENROLLMENT_COMPLETED',
          payload.certificateId,
        ]),
        userId: payload.studentId,
        type: NotificationType.CERTIFICATE_ISSUED,
        title: 'Your certificate is ready',
        body: 'Congratulations on completing the course! Your certificate has been issued and is available in your account.',
        metadata: {
          enrollmentId: payload.enrollmentId,
          courseId: payload.courseId,
          certificateId: payload.certificateId,
        },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Certificate issued notification for ${payload.certificateId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: ENROLLMENT_COMPLETED_ROUTING_KEY,
        retryRoutingKey: ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY,
      });
    }
  }
}
