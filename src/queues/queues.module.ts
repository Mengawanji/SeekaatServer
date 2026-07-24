import { Module } from '@nestjs/common';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { AppConfigModule } from '../config/app-config.module';
import { AppConfigService } from '../config/app-config.service';
import {
  COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_QUEUE,
  COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY,
  COURSE_PUBLISH_DECIDED_RETRY_QUEUE,
  COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
  COURSE_PUBLISH_DECIDED_ROUTING_KEY,
  ENROLLMENT_COMPLETED_RETRY_QUEUE,
  ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY,
  ENROLLMENT_COMPLETED_ROUTING_KEY,
  ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_QUEUE,
  ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY,
  ESCALATION_ANSWERED_RETRY_QUEUE,
  ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
  ESCALATION_ANSWERED_ROUTING_KEY,
  ESCALATION_CREATED_RETRY_QUEUE,
  ESCALATION_CREATED_RETRY_ROUTING_KEY,
  ESCALATION_CREATED_ROUTING_KEY,
  ESCALATION_EXPIRED_RETRY_QUEUE,
  ESCALATION_EXPIRED_RETRY_ROUTING_KEY,
  ESCALATION_EXPIRED_ROUTING_KEY,
  EVENTS_DEAD_LETTER_EXCHANGE,
  EVENTS_DEAD_LETTER_QUEUE,
  EVENTS_EXCHANGE,
  INSTRUCTOR_APPROVAL_DECIDED_RETRY_QUEUE,
  INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY,
  INSTRUCTOR_APPROVAL_DECIDED_ROUTING_KEY,
  LESSON_CONTENT_UPDATED_RETRY_QUEUE,
  LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
  LESSON_CONTENT_UPDATED_ROUTING_KEY,
  REFUND_DECIDED_RETRY_QUEUE,
  REFUND_DECIDED_RETRY_ROUTING_KEY,
  REFUND_DECIDED_ROUTING_KEY,
  TRANSCODE_RETRY_QUEUE,
  TRANSCODE_RETRY_ROUTING_KEY,
  TRANSCODE_ROUTING_KEY,
} from './config/rabbitmq.constants';
import { EventPublisherService } from './producers/event-publisher.service';

@Module({
  imports: [
    RabbitMQModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (appConfig: AppConfigService) => ({
        uri: appConfig.rabbitmqUrl,
        connectionInitOptions: { wait: false },
        exchanges: [
          { name: EVENTS_EXCHANGE, type: 'topic' },
          { name: EVENTS_DEAD_LETTER_EXCHANGE, type: 'topic' },
        ],
        queues: [
          {
            name: EVENTS_DEAD_LETTER_QUEUE,
            exchange: EVENTS_DEAD_LETTER_EXCHANGE,
            routingKey: '#',
          },
          // Passive TTL+DLX "delay queue" for uploads' transcode bounded
          // retry (rabbitmq.constants.ts) — no consumer of its own; messages
          // sit here until their per-message `expiration` elapses, then
          // dead-letter back onto the real transcode queue for redelivery.
          {
            name: TRANSCODE_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: TRANSCODE_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': TRANSCODE_ROUTING_KEY,
              },
            },
          },
          // Same passive TTL+DLX delay-queue pattern as transcode above, one
          // per `ai` (Phase 10) consumer — each event type dead-letters back
          // onto its own main routing key, so a single shared retry queue
          // can't work here (a queue's `x-dead-letter-routing-key` is fixed
          // per queue, not per message).
          {
            name: LESSON_CONTENT_UPDATED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: LESSON_CONTENT_UPDATED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': LESSON_CONTENT_UPDATED_ROUTING_KEY,
              },
            },
          },
          {
            name: ESCALATION_ANSWERED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: ESCALATION_ANSWERED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': ESCALATION_ANSWERED_ROUTING_KEY,
              },
            },
          },
          {
            name: COURSE_PUBLISH_DECIDED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: COURSE_PUBLISH_DECIDED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': COURSE_PUBLISH_DECIDED_ROUTING_KEY,
              },
            },
          },
          // `notifications` (Phase 11) — see each constant's doc comment in
          // rabbitmq.constants.ts for why every one of these gets its own
          // delay queue rather than reusing an existing one.
          {
            name: ESCALATION_CREATED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: ESCALATION_CREATED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': ESCALATION_CREATED_ROUTING_KEY,
              },
            },
          },
          {
            name: ESCALATION_EXPIRED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: ESCALATION_EXPIRED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': ESCALATION_EXPIRED_ROUTING_KEY,
              },
            },
          },
          {
            name: INSTRUCTOR_APPROVAL_DECIDED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: INSTRUCTOR_APPROVAL_DECIDED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key':
                  INSTRUCTOR_APPROVAL_DECIDED_ROUTING_KEY,
              },
            },
          },
          {
            name: REFUND_DECIDED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: REFUND_DECIDED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': REFUND_DECIDED_ROUTING_KEY,
              },
            },
          },
          {
            name: ENROLLMENT_COMPLETED_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: ENROLLMENT_COMPLETED_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': ENROLLMENT_COMPLETED_ROUTING_KEY,
              },
            },
          },
          {
            name: ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: ESCALATION_ANSWERED_NOTIFICATIONS_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': ESCALATION_ANSWERED_ROUTING_KEY,
              },
            },
          },
          {
            name: COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_QUEUE,
            exchange: EVENTS_EXCHANGE,
            routingKey: COURSE_PUBLISH_DECIDED_NOTIFICATIONS_RETRY_ROUTING_KEY,
            options: {
              arguments: {
                'x-dead-letter-exchange': EVENTS_EXCHANGE,
                'x-dead-letter-routing-key': COURSE_PUBLISH_DECIDED_ROUTING_KEY,
              },
            },
          },
        ],
      }),
    }),
  ],
  providers: [EventPublisherService],
  exports: [RabbitMQModule, EventPublisherService],
})
export class QueuesModule {}
