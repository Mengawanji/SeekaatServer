import { createHash } from 'node:crypto';

// NUL is illegal in normal text content, so it can't collide with real data.
const PART_SEPARATOR = String.fromCharCode(0);

/**
 * Deterministic hash over an ordered list of content parts (e.g. a lesson's
 * `textContent` plus its assets' `transcriptText`) — used as `Lesson.contentHash`
 * (database-schema.md §1) to detect meaningful content changes without an
 * explicit version history.
 */
export function computeContentHash(parts: string[]): string {
  return createHash('sha256').update(parts.join(PART_SEPARATOR)).digest('hex');
}
