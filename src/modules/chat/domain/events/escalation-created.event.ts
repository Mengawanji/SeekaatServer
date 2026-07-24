import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { ESCALATION_CREATED_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * Published whenever a student message escalates to the course's instructor
 * (dependency-graph.md). Consumed by `notifications` (Phase 11) to notify
 * the instructor. Routing key moved to the shared constant now that a real
 * consumer exists, matching `PurchaseCompletedEvent`'s Phase 8 migration.
 */
export class EscalationCreatedEvent implements DomainEvent {
  readonly routingKey = ESCALATION_CREATED_ROUTING_KEY;

  constructor(
    readonly escalationId: string,
    readonly messageId: string,
    readonly courseId: string,
    readonly instructorId: string,
  ) {}
}
