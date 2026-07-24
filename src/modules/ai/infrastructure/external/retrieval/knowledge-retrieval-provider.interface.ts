export const KNOWLEDGE_RETRIEVAL_PROVIDER = Symbol(
  'KNOWLEDGE_RETRIEVAL_PROVIDER',
);

export interface RetrievedChunk {
  id: string;
  chunkText: string;
  /** Cosine similarity, `1 - cosine distance` (database-schema.md §3.4) — higher is more relevant. */
  similarity: number;
}

/**
 * pgvector HNSW similarity search (architecture.md §6.2), isolated behind an
 * interface the same way `IPaymentGateway` isolates the Stripe SDK
 * (module-checklist.md: "External clients ... isolated in
 * infrastructure/external, mockable via interface") — even though this one
 * queries our own database rather than a third-party API, it's a distinct
 * concern from ordinary CRUD persistence (`IKnowledgeChunkRepository`),
 * matching folder-structure.md's CQRS template split between
 * `infrastructure/persistence` and `infrastructure/external/retrieval`.
 */
export interface IKnowledgeRetrievalProvider {
  /**
   * Top-`topK` chunks across `lessonIds` (a course's full lesson set —
   * retrieval is course-scoped, not lesson-scoped, architecture.md §6.2),
   * ordered by similarity descending. Returns `[]` immediately for an empty
   * `lessonIds` without querying (an empty SQL `IN ()` is invalid).
   */
  findRelevant(
    lessonIds: string[],
    queryEmbedding: number[],
    topK: number,
  ): Promise<RetrievedChunk[]>;
}
