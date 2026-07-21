import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { QueuesModule } from '../queues/queues.module';
import { HealthController } from './health.controller';
import { RedisHealthIndicator } from './indicators/redis.health-indicator';
import { RabbitMQHealthIndicator } from './indicators/rabbitmq.health-indicator';

@Module({
  imports: [TerminusModule, QueuesModule],
  controllers: [HealthController],
  providers: [RedisHealthIndicator, RabbitMQHealthIndicator],
})
export class HealthModule {}
