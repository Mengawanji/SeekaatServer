import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { ESCALATION_EXPIRED_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * Published by `jobs/escalation-sweep` when an `OPEN` escalation passes
 * `expiresAt` (createdAt + 7 days) without an instructor answer
 * (architecture.md §6.6). Consumed by `notifications` (Phase 11) to notify
 * the student. Routing key moved to the shared constant now that a real
 * consumer exists, matching `PurchaseCompletedEvent`'s Phase 8 migration.
 */
export class EscalationExpiredEvent implements DomainEvent {
  readonly routingKey = ESCALATION_EXPIRED_ROUTING_KEY;

  constructor(
    readonly escalationId: string,
    readonly studentId: string,
    readonly courseId: string,
  ) {}
}
