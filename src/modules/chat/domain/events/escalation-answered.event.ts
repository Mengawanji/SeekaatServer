import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { ESCALATION_ANSWERED_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * Published on `POST /escalations/:id/answer` (api-spec.md). Consumed by
 * `ai` (Phase 10 — embeds the instructor answer into the course's knowledge
 * base as `KnowledgeSourceType.INSTRUCTOR_ANSWER`) and `notifications`
 * (Phase 11 — notifies the student), per dependency-graph.md's event table.
 * Routing key moved to the shared constant now that `ai`'s real consumer
 * exists, matching `PurchaseCompletedEvent`'s Phase 8 migration;
 * `notifications` still binds its own separate queue against the same key
 * once it lands.
 *
 * `lessonId` (Phase 10 addition, not in the original stub — Escalation
 * itself carries no lesson reference, only the `Message` it's linked to
 * does) is the lesson the student was on when they asked the question that
 * escalated. `KnowledgeChunk.lessonId` is a required FK (database-schema.md
 * §4), so when this is `null` (the student asked with no lesson context),
 * `ai`'s consumer has nowhere to attach the resulting chunk and skips
 * re-embedding for that answer — a narrow, documented limitation, not a
 * missed case: the escalation is still fully answered and delivered to the
 * student either way, only the knowledge-base enrichment step is skipped.
 */
export class EscalationAnsweredEvent implements DomainEvent {
  readonly routingKey = ESCALATION_ANSWERED_ROUTING_KEY;

  constructor(
    readonly escalationId: string,
    readonly messageId: string,
    readonly courseId: string,
    readonly studentId: string,
    readonly instructorAnswer: string,
    readonly lessonId: string | null,
  ) {}
}
