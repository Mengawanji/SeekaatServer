import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

/**
 * Published on `POST /escalations/:id/answer` (api-spec.md). Consumed by
 * `ai` (Phase 10 — embeds the instructor answer into the course's knowledge
 * base) and `notifications` (Phase 11 — notifies the student), per
 * dependency-graph.md's event table. Neither consumer exists yet — no queue
 * binding for this routing key today, same as `LessonContentUpdatedEvent`
 * before `ai` existed.
 */
export class EscalationAnsweredEvent implements DomainEvent {
  readonly routingKey = 'escalation.answered';

  constructor(
    readonly escalationId: string,
    readonly messageId: string,
    readonly courseId: string,
    readonly studentId: string,
    readonly instructorAnswer: string,
  ) {}
}
