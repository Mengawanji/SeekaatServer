import { Injectable } from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import {
  EVENTS_DEAD_LETTER_EXCHANGE,
  EVENTS_EXCHANGE,
} from '../config/rabbitmq.constants';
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

  /**
   * Schedules a bounded-retry redelivery of `event` after `delayMs` via the
   * TTL+DLX "delay queue" pattern (see rabbitmq.constants.ts). `routingKey`
   * defaults to the event's own, but callers doing retry scheduling
   * typically pass the *retry* routing key instead (e.g.
   * `TRANSCODE_RETRY_ROUTING_KEY`), not the event's normal one.
   */
  async publishWithDelay(
    event: DomainEvent,
    delayMs: number,
    routingKey: string = event.routingKey,
  ): Promise<void> {
    await this.amqpConnection.publish(EVENTS_EXCHANGE, routingKey, event, {
      expiration: String(delayMs),
    });
  }

  /** Sends `event` straight to the shared dead-letter queue for manual inspection (bounded-retry exhausted). */
  async publishToDeadLetter(event: DomainEvent): Promise<void> {
    await this.amqpConnection.publish(
      EVENTS_DEAD_LETTER_EXCHANGE,
      event.routingKey,
      event,
    );
  }
}
