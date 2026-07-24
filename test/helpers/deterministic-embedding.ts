import { createHash } from 'node:crypto';

/**
 * Deterministic stand-in for `text-embedding-3-large` used by e2e tests:
 * same input text always produces the same vector, and different text
 * produces a measurably different vector — everything the ai module's own
 * exit criterion needs ("re-embedding after a lesson edit measurably
 * changes retrieval results") without a real OpenAI API call. Seeded from a
 * sha256 hash of the text and expanded via a simple xorshift32 PRNG to the
 * real 3072-dimension shape, so it's a drop-in for both the in-process fake
 * `IEmbeddingProvider` and the spawned worker process's fake OpenAI HTTP
 * server — same algorithm on both sides of that process boundary.
 */
export function deterministicEmbedding(text: string, dims = 3072): number[] {
  const hash = createHash('sha256').update(text).digest();
  let state = hash.readUInt32LE(0) || 1;

  const vector: number[] = [];
  for (let i = 0; i < dims; i++) {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    vector.push((state / 0xffffffff) * 2 - 1);
  }
  return vector;
}
