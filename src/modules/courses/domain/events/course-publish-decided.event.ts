import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

export type CoursePublishDecision = 'APPROVED' | 'REJECTED';

/**
 * Published on `PATCH /courses/:id/approve` and `.../reject` (api-spec.md).
 * Consumed by `notifications` (instructor notification) and `ai` (bulk-embed
 * all lessons on first publish) per dependency-graph.md's event table.
 *
 * As with `InstructorApprovalDecidedEvent` (Phase 3), dependency-graph.md
 * originally attributed this event to the not-yet-built `admin` module;
 * `admin` (Phase 12) has no owned persistence, so the module that owns the
 * `Course` state transition — `courses` — publishes it directly. `admin`'s
 * future `AdminOrchestrationService` will call into this module's existing
 * approve/reject service rather than re-publish the event itself.
 */
export class CoursePublishDecidedEvent implements DomainEvent {
  readonly routingKey = 'course.publish.decided';

  constructor(
    readonly courseId: string,
    readonly instructorId: string,
    readonly decision: CoursePublishDecision,
    readonly reason?: string,
  ) {}
}
