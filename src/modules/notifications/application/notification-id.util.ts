import { createHash } from 'node:crypto';

/**
 * Fixed, arbitrary namespace UUID (generated once, never to change) for
 * deriving deterministic `Notification.id` values from an event's own
 * identifying fields. RabbitMQ's at-least-once delivery (plus this module's
 * own bounded-retry redelivery, see `application/events/*.consumer.ts`)
 * means the same logical event can reach a consumer more than once;
 * `Notification.id` is `@id @default(uuid())` (database-schema.md), so
 * pre-computing the same id for the same logical event and letting
 * `INotificationRepository.create`'s P2002 catch treat a repeat as a no-op
 * makes delivery idempotent without adding a schema migration — the exact
 * same "explicit pre-generated id as the idempotency key" trick `chat`'s
 * `ChatGateway.handleMessageSend` already uses for its assistant message id.
 */
const NOTIFICATION_ID_NAMESPACE = '9f1a9d3e-9c2a-4b7e-8f7a-3e6b1c8b9a2d';

/**
 * A hand-rolled RFC 4122 §4.3 UUIDv5 (namespace + SHA-1), not the `uuid`
 * npm package's `v5()`: `uuid@14` ships ESM-only (`"type": "module"`, no
 * CJS build in `dist-node/`), which breaks both `ts-jest` (CommonJS) and
 * this project's compiled-to-CommonJS Nest build at runtime
 * (`ERR_REQUIRE_ESM`) — discovered when the unit tests below failed to
 * parse it. `node:crypto` (already used elsewhere, e.g. `chat.gateway.ts`'s
 * `randomUUID`) needs no such dependency.
 */
function uuidV5(name: string, namespace: string): string {
  const namespaceBytes = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const hash = createHash('sha1')
    .update(namespaceBytes)
    .update(Buffer.from(name, 'utf8'))
    .digest();

  const bytes = hash.subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant

  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

/**
 * Deterministically derives a `Notification.id` from parts that uniquely
 * identify one logical (event, recipient) pair — e.g.
 * `['ESCALATION_CREATED', escalationId]`. The same parts always produce the
 * same id; different parts (including a different recipient for the same
 * source event) always produce a different one.
 */
export function deterministicNotificationId(parts: string[]): string {
  return uuidV5(parts.join(':'), NOTIFICATION_ID_NAMESPACE);
}
