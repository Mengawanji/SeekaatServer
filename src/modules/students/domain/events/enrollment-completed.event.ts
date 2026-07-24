import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { ENROLLMENT_COMPLETED_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * Published once, immediately after `CertificateIssuanceService` creates the
 * `Certificate` row for a newly-100%-complete enrollment
 * (dependency-graph.md: "students (internal, on 100% progress)"). Consumed
 * by `notifications` (Phase 11) to notify the student their certificate is
 * ready. Routing key moved to the shared constant now that a real consumer
 * exists, matching `PurchaseCompletedEvent`'s Phase 8 migration.
 * Certificate issuance itself is **not** driven by consuming this event: it
 * happens synchronously in `CertificateIssuanceService`, in the same call
 * that determines 100% completion, so the module-checklist exit criterion
 * ("exactly one Certificate, idempotently") doesn't depend on async
 * delivery ordering.
 */
export class EnrollmentCompletedEvent implements DomainEvent {
  readonly routingKey = ENROLLMENT_COMPLETED_ROUTING_KEY;

  constructor(
    readonly enrollmentId: string,
    readonly studentId: string,
    readonly courseId: string,
    readonly certificateId: string,
  ) {}
}
