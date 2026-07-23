import { DomainEvent } from '../../../../queues/producers/domain-event.interface';
import { PURCHASE_COMPLETED_ROUTING_KEY } from '../../../../queues/config/rabbitmq.constants';

/**
 * Published from the Stripe webhook handler when a `checkout.session.completed`
 * event transitions a `Purchase` from `PENDING` to `COMPLETED` for the first
 * time (dependency-graph.md). Consumed by `students` (Phase 7), which already
 * stubbed this exact contract — `PurchaseCompletedEventPayload` in
 * `students/application/events/purchase-completed.event.ts` — ahead of this
 * module being built; the routing key constant is shared from
 * `queues/config/rabbitmq.constants.ts` so both sides can never drift.
 */
export class PurchaseCompletedEvent implements DomainEvent {
  readonly routingKey = PURCHASE_COMPLETED_ROUTING_KEY;

  constructor(
    readonly purchaseId: string,
    readonly studentId: string,
    readonly courseId: string,
  ) {}
}
