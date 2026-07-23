import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

/**
 * Published by `jobs/escalation-sweep` when an `OPEN` escalation passes
 * `expiresAt` (createdAt + 7 days) without an instructor answer
 * (architecture.md §6.6). Consumed by `notifications` (Phase 11, not yet
 * built — no queue binding exists for it today).
 */
export class EscalationExpiredEvent implements DomainEvent {
  readonly routingKey = 'escalation.expired';

  constructor(
    readonly escalationId: string,
    readonly studentId: string,
    readonly courseId: string,
  ) {}
}
