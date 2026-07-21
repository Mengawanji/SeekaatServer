import { Injectable } from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { HealthIndicatorService } from '@nestjs/terminus';

@Injectable()
export class RabbitMQHealthIndicator {
  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  check(key: string) {
    const indicator = this.healthIndicatorService.check(key);
    if (this.amqpConnection.connected) {
      return indicator.up();
    }
    return indicator.down({
      message: 'RabbitMQ connection is not established',
    });
  }
}
