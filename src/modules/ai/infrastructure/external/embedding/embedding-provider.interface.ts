export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');

/**
 * Isolates the OpenAI SDK's embeddings endpoint behind an interface
 * (module-checklist.md: "External clients ... isolated in
 * infrastructure/external, mockable via interface") — no `openai` SDK type
 * ever appears outside `infrastructure/external/embedding/`. Used both by
 * `GenerateAnswerCommandHandler` (embedding the live question, API process)
 * and the embedding pipeline (`jobs/embedding-worker/`, embedding chunk
 * text, worker process).
 */
export interface IEmbeddingProvider {
  /** One 3072-dim vector per input string, same order. */
  embed(texts: string[]): Promise<number[][]>;
}
