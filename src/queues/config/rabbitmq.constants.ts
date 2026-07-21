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
