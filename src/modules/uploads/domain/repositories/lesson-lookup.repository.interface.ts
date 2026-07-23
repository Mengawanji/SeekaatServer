export const LESSON_LOOKUP_REPOSITORY = Symbol('LESSON_LOOKUP_REPOSITORY');

export interface LessonLookup {
  id: string;
  instructorId: string;
}

/**
 * Minimal read-only view onto `Lesson` (joined through to its course's
 * `instructorId`), owned by `lessons` (Phase 5). Kept as `uploads`' own tiny
 * repository rather than a literal `imports: [LessonsModule]` —
 * dependency-graph.md lists `uploads` as having **no** module dependencies
 * ("standalone, exports AssetService"), so this reads the shared tables
 * directly, the same pattern used by `instructors`' analytics, `courses`'
 * eligibility checks, and `lessons`' own `ICourseLookupRepository`.
 */
export interface ILessonLookupRepository {
  findById(lessonId: string): Promise<LessonLookup | null>;
}
