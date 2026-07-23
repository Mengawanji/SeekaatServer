import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

/**
 * Published once, immediately after `CertificateIssuanceService` creates the
 * `Certificate` row for a newly-100%-complete enrollment
 * (dependency-graph.md: "students (internal, on 100% progress)"). Consumed
 * by `notifications` (Phase 11, not yet built — no queue binding exists for
 * it today, same as `LessonContentUpdatedEvent` before `ai` (Phase 10)
 * existed). Certificate issuance itself is **not** driven by consuming this
 * event: it happens synchronously in `CertificateIssuanceService`, in the
 * same call that determines 100% completion, so the module-checklist exit
 * criterion ("exactly one Certificate, idempotently") doesn't depend on
 * async delivery ordering.
 */
export class EnrollmentCompletedEvent implements DomainEvent {
  readonly routingKey = 'enrollment.completed';

  constructor(
    readonly enrollmentId: string,
    readonly studentId: string,
    readonly courseId: string,
    readonly certificateId: string,
  ) {}
}
