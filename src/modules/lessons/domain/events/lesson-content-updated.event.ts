import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

/**
 * Published from `PATCH /lessons/:id` and `POST /sections/:id/lessons` only
 * when the lesson's computed content (textContent + asset transcripts)
 * actually changes — never on a save that leaves the content identical
 * (implementation-plan.md's Phase 5 exit criterion). Consumed by `ai`
 * (Phase 10) to re-chunk and re-embed the lesson's `KnowledgeChunk` rows.
 */
export class LessonContentUpdatedEvent implements DomainEvent {
  readonly routingKey = 'lesson.content.updated';

  constructor(
    readonly lessonId: string,
    readonly courseId: string,
  ) {}
}
