import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

/**
 * Published whenever a student message escalates to the course's instructor
 * (dependency-graph.md). Consumed by `notifications` (Phase 11, not yet
 * built — no queue binding exists for it today, same as
 * `LessonContentUpdatedEvent` before `ai` existed).
 */
export class EscalationCreatedEvent implements DomainEvent {
  readonly routingKey = 'escalation.created';

  constructor(
    readonly escalationId: string,
    readonly messageId: string,
    readonly courseId: string,
    readonly instructorId: string,
  ) {}
}
