import { Injectable, Logger } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { NotificationType } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import {
  EVENTS_EXCHANGE,
  REFUND_DECIDED_QUEUE,
  REFUND_DECIDED_RETRY_ROUTING_KEY,
  REFUND_DECIDED_ROUTING_KEY,
} from '../../../../queues/config/rabbitmq.constants';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { NotificationService } from '../services/notification.service';
import { deterministicNotificationId } from '../notification-id.util';
import {
  RetryableConsumerPayload,
  retryOrDeadLetter,
} from './retry-or-dead-letter.util';

/** Consumer-side payload shape for `RefundDecidedEvent` (published by `payments`). */
export interface RefundDecidedPayload extends RetryableConsumerPayload {
  refundId: string;
  purchaseId: string;
  studentId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string;
}

@Injectable()
export class RefundDecidedConsumer {
  private readonly logger = new Logger(RefundDecidedConsumer.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly eventPublisher: EventPublisherService,
    private readonly appConfig: AppConfigService,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: REFUND_DECIDED_ROUTING_KEY,
    queue: REFUND_DECIDED_QUEUE,
  })
  async handleRefundDecided(payload: RefundDecidedPayload): Promise<void> {
    try {
      const approved = payload.decision === 'APPROVED';
      await this.notificationService.dispatch({
        id: deterministicNotificationId(['REFUND_DECIDED', payload.refundId]),
        userId: payload.studentId,
        type: NotificationType.REFUND_PROCESSED,
        title: approved
          ? 'Your refund was approved'
          : 'Your refund request was declined',
        body: approved
          ? 'Your refund has been processed and will appear on your original payment method shortly.'
          : payload.reason
            ? `Your refund request was declined. Reason: ${payload.reason}`
            : 'Your refund request was declined.',
        metadata: {
          refundId: payload.refundId,
          purchaseId: payload.purchaseId,
          decision: payload.decision,
        },
      });
    } catch (error) {
      await retryOrDeadLetter({
        payload,
        error,
        logger: this.logger,
        eventLabel: `Refund decision notification for ${payload.refundId}`,
        eventPublisher: this.eventPublisher,
        appConfig: this.appConfig,
        mainRoutingKey: REFUND_DECIDED_ROUTING_KEY,
        retryRoutingKey: REFUND_DECIDED_RETRY_ROUTING_KEY,
      });
    }
  }
}
