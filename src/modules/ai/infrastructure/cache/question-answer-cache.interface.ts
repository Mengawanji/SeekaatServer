export const QUESTION_ANSWER_CACHE = Symbol('QUESTION_ANSWER_CACHE');

export interface CachedAnswer {
  answer: string;
  confidence: number;
  needsEscalation: boolean;
  retrievedChunkIds: string[];
}

/**
 * Near-duplicate-question short-circuit (architecture.md §6.8's cost
 * control): a normalized-question hash, scoped per (course, lesson), so a
 * repeat/near-repeat question skips embedding + retrieval + generation
 * entirely.
 */
export interface IQuestionAnswerCache {
  get(
    courseId: string,
    lessonId: string | undefined,
    question: string,
  ): Promise<CachedAnswer | null>;

  set(
    courseId: string,
    lessonId: string | undefined,
    question: string,
    value: CachedAnswer,
  ): Promise<void>;
}
