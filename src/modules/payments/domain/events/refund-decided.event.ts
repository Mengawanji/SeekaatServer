import { DomainEvent } from '../../../../queues/producers/domain-event.interface';

export type RefundDecision = 'APPROVED' | 'REJECTED';

/**
 * Published on `PATCH /payments/refund-requests/:id/approve` and
 * `.../reject` (api-spec.md). Consumed by `notifications` (Phase 11) to tell
 * the student the outcome — see dependency-graph.md's event table.
 *
 * As with `InstructorApprovalDecidedEvent` (Phase 3) and
 * `CoursePublishDecidedEvent` (Phase 4), dependency-graph.md originally
 * attributed this event's *publisher* to the not-yet-built `admin` module
 * and additionally listed `payments` as a *consumer* (implying the Stripe
 * refund call itself would run as a reaction to consuming this event).
 * `admin` (Phase 12) has no owned persistence, and `payments` owns the
 * `Refund`/`Purchase` state transition outright, so — matching the same
 * "resolved" correction already applied twice — the module that owns that
 * transition publishes this event directly, and executes the real Stripe
 * refund call synchronously inside the same `approve()` request that
 * publishes it, not by consuming its own event. `admin`'s future
 * `AdminOrchestrationService` will call into this module's existing
 * approve/reject service rather than re-publish the event itself.
 */
export class RefundDecidedEvent implements DomainEvent {
  readonly routingKey = 'refund.decided';

  constructor(
    readonly refundId: string,
    readonly purchaseId: string,
    readonly studentId: string,
    readonly decision: RefundDecision,
    readonly reason?: string,
  ) {}
}
