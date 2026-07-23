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
