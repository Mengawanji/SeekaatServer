/**
 * Consumer-side contract for `PurchaseCompletedEvent`
 * (dependency-graph.md: published by `payments`, consumed by `students` to
 * create an `Enrollment`). Stubbed here per implementation-plan.md's Phase 7
 * note: "stub the event contract now, wire the real producer in Phase 8" —
 * `payments` doesn't exist yet, so there is no `payments/domain/events/`
 * to define the canonical (publisher-side) class. When Phase 8 builds
 * `payments`, its `PurchaseCompletedEvent` domain event class must publish
 * with this exact routing key and payload shape; `students` only ever needs
 * the payload shape to deserialize what it consumes, hence a plain
 * interface rather than a `DomainEvent`-implementing class here.
 */
export interface PurchaseCompletedEventPayload {
  purchaseId: string;
  studentId: string;
  courseId: string;
}
