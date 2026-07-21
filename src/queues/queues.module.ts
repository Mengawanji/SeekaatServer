import { Module } from '@nestjs/common';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { AppConfigModule } from '../config/app-config.module';
import { AppConfigService } from '../config/app-config.service';
import {
  EVENTS_DEAD_LETTER_EXCHANGE,
  EVENTS_DEAD_LETTER_QUEUE,
  EVENTS_EXCHANGE,
} from './config/rabbitmq.constants';

@Module({
  imports: [
    RabbitMQModule.forRootAsync(RabbitMQModule, {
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
        ],
      }),
    }),
  ],
  exports: [RabbitMQModule],
})
export class QueuesModule {}
