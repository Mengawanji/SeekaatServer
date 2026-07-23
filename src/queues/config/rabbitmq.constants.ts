/**
 * Top-level exchange topology shared across the event table in
 * dependency-graph.md. Each consuming module declares its own queue +
 * binding against EVENTS_EXCHANGE when it's built (e.g. `students` binds a
 * queue for `PurchaseCompletedEvent`) — this file only owns the exchanges
 * and the shared dead-letter queue, not per-event queues.
 */
export const EVENTS_EXCHANGE = 'seekaat.events';
export const EVENTS_DEAD_LETTER_EXCHANGE = 'seekaat.events.dlx';
export const EVENTS_DEAD_LETTER_QUEUE = 'seekaat.events.dlq';

/**
 * Bounded exponential-backoff retry for `uploads`' transcode work queue
 * (architecture.md §7: "RabbitMQ consumers ... use bounded retry with
 * exponential backoff; after max attempts, message routes to a dead-letter
 * queue"). `TRANSCODE_RETRY_QUEUE` has no consumer of its own — messages are
 * republished there with a per-message `expiration` (the backoff delay) and
 * a `x-dead-letter-*` argument pointing back at `TRANSCODE_ROUTING_KEY`, so
 * they fall back onto the main transcode queue once the delay elapses. This
 * is the standard TTL+DLX "delay queue" pattern, used in place of the
 * RabbitMQ delayed-message-exchange plugin (not installed on the community
 * image). The main queue itself is declared locally by the transcode
 * consumer (`jobs/transcode-worker/`), which owns the actual handler.
 */
export const TRANSCODE_ROUTING_KEY = 'asset.transcode.requested';
export const TRANSCODE_QUEUE = 'seekaat.uploads.transcode';
export const TRANSCODE_RETRY_ROUTING_KEY = 'asset.transcode.retry';
export const TRANSCODE_RETRY_QUEUE = 'seekaat.uploads.transcode.retry';

/**
 * Consumed by `students` (Phase 7) to create an `Enrollment` linked to the
 * completed `Purchase` (dependency-graph.md's event table). Stubbed ahead of
 * the real producer: `payments` (Phase 8) doesn't exist yet, so no module
 * publishes this routing key today — implementation-plan.md's Phase 7 note
 * explicitly calls for stubbing the contract now and wiring the real
 * producer later. A plain `@RabbitSubscribe({ queue: ... })` (no bounded
 * retry/DLQ machinery, unlike transcode) is sufficient here: the handler is
 * a single idempotent DB write (guarded by `Enrollment.purchaseId`'s unique
 * constraint), not a multi-step external-I/O pipeline prone to transient
 * failure.
 */
export const PURCHASE_COMPLETED_ROUTING_KEY = 'purchase.completed';
export const PURCHASE_COMPLETED_QUEUE = 'seekaat.students.purchase-completed';
