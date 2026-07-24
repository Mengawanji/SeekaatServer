/**
 * Confidence gate threshold (architecture.md §6.4, exact value: "confidence
 * <= 3.5"). Not env-configurable — it's a stated product/architecture
 * decision, not an environment-specific tuning knob.
 */
export const CONFIDENCE_THRESHOLD = 3.5;

/** Top-k chunks pulled per retrieval query (database-schema.md §3.4's example query). */
export const RETRIEVAL_TOP_K = 5;

/**
 * Below this cosine similarity, a retrieved chunk is treated as noise, not
 * real context — applied in application code after the raw pgvector query
 * (database-schema.md's documented query has no similarity filter of its
 * own, only `ORDER BY ... LIMIT`), so the threshold can be tuned without a
 * migration. A course with chunks but none this relevant to the question is
 * treated identically to a course with zero chunks: no matching content,
 * escalate rather than force a low-quality answer through the LLM.
 */
export const MIN_SIMILARITY_THRESHOLD = 0.5;

/**
 * `text-embedding-3-large` (architecture.md's Tech Stack table), fixed at
 * 3072 dimensions to match `KnowledgeChunk.embedding`'s `halfvec(3072)`
 * column (database-schema.md §1) — deliberately NOT env-configurable, see
 * `env.schema.ts`'s `OPENAI_CHAT_MODEL` comment for why.
 */
export const EMBEDDING_MODEL = 'text-embedding-3-large';

/** Deterministic paragraph-aware chunker target size (application/services/text-chunker.service.ts). */
export const MAX_CHUNK_CHARS = 1200;

/** Near-duplicate-question cache TTL (architecture.md §6.8's cost-control cache). */
export const QUESTION_CACHE_TTL_SECONDS = 3600;
