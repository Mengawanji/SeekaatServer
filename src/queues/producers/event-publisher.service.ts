import { Injectable } from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { EVENTS_EXCHANGE } from '../config/rabbitmq.constants';
import { DomainEvent } from './domain-event.interface';

/**
 * Thin wrapper feature modules inject to publish a domain event onto the
 * shared `EVENTS_EXCHANGE` topic exchange — see folder-structure.md's
 * `queues/producers/` note. Modules never touch `AmqpConnection` directly so
 * the exchange topology stays centralized here.
 */
@Injectable()
export class EventPublisherService {
  constructor(private readonly amqpConnection: AmqpConnection) {}

  async publish(event: DomainEvent): Promise<void> {
    await this.amqpConnection.publish(EVENTS_EXCHANGE, event.routingKey, event);
  }
}
