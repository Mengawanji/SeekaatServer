import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

export type InstructorApprovalDecision = 'APPROVED' | 'REJECTED';

/**
 * Published on `PATCH /instructors/applications/:id/approve` and
 * `.../reject` (api-spec.md). Consumed by `notifications` (Phase 11) to tell
 * the applicant the outcome — see dependency-graph.md's event table.
 *
 * dependency-graph.md originally attributed this event to the not-yet-built
 * `admin` module; `admin` (Phase 12) is a thin composition layer with no
 * owned persistence of its own (architecture.md §3), so the actual publish
 * must happen here, in the module that owns the `InstructorProfile`
 * transition. `admin`'s future `AdminOrchestrationService` will call into
 * this module's application service rather than re-publish the event itself.
 */
export class InstructorApprovalDecidedEvent implements DomainEvent {
  readonly routingKey = 'instructor.approval.decided';

  constructor(
    readonly instructorProfileId: string,
    readonly applicantUserId: string,
    readonly decision: InstructorApprovalDecision,
    readonly reason?: string,
  ) {}
}
