import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { LESSON_CONTENT_UPDATED_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * Published from `PATCH /lessons/:id` and `POST /sections/:id/lessons` only
 * when the lesson's computed content (textContent + asset transcripts)
 * actually changes — never on a save that leaves the content identical
 * (implementation-plan.md's Phase 5 exit criterion). Consumed by `ai`
 * (Phase 10, `jobs/embedding-worker/`) to re-chunk and re-embed the lesson's
 * `KnowledgeChunk` rows. Routing key moved to the shared constant now that a
 * real consumer exists, matching `PurchaseCompletedEvent`'s Phase 8
 * migration.
 */
export class LessonContentUpdatedEvent implements DomainEvent {
  readonly routingKey = LESSON_CONTENT_UPDATED_ROUTING_KEY;

  constructor(
    readonly lessonId: string,
    readonly courseId: string,
  ) {}
}
