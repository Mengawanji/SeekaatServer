import { KnowledgeSourceType } from '@prisma/client';

export const KNOWLEDGE_CHUNK_REPOSITORY = Symbol('KNOWLEDGE_CHUNK_REPOSITORY');

export interface ChunkInput {
  chunkText: string;
  chunkIndex: number;
  /** 3072-dim `text-embedding-3-large` vector. */
  embedding: number[];
}

/**
 * Write side of the `KnowledgeChunk` aggregate (`ai`'s owned persistence,
 * architecture.md §4). Raw SQL, not `prisma.knowledgeChunk.create()|.createMany()`:
 * `embedding` is declared `Unsupported("halfvec(3072)")` in the schema, which
 * Prisma Client excludes entirely from its generated write input types.
 */
export interface IKnowledgeChunkRepository {
  /**
   * Deletes every existing chunk for `(sourceType, sourceId)` and inserts
   * `chunks` in its place, atomically — the simplest correct way to handle
   * both "lesson content changed" (old chunks are now stale) and "escalation
   * re-answered" (shouldn't happen given `EscalationStatus` is one-way
   * `OPEN → ANSWERED`, but idempotent either way). An empty `chunks` array
   * still clears out stale rows (e.g. a lesson edited down to empty content).
   */
  replaceForSource(
    lessonId: string,
    sourceType: KnowledgeSourceType,
    sourceId: string,
    chunks: ChunkInput[],
  ): Promise<void>;
}
