import { Module } from '@nestjs/common';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { AppConfigModule } from '../config/app-config.module';
import { AppConfigService } from '../config/app-config.service';
import {
  EVENTS_DEAD_LETTER_EXCHANGE,
  EVENTS_DEAD_LETTER_QUEUE,
  EVENTS_EXCHANGE,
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
        ],
      }),
    }),
  ],
  providers: [EventPublisherService],
  exports: [RabbitMQModule, EventPublisherService],
})
export class QueuesModule {}
