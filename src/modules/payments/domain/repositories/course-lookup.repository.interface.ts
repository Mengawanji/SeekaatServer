export const COURSE_LOOKUP_REPOSITORY = Symbol('COURSE_LOOKUP_REPOSITORY');

export interface PurchasableCourse {
  id: string;
  title: string;
  priceCents: number;
}

/**
 * Minimal read-only view onto `Course` (owned by `courses`, Phase 4), kept as
 * `payments`' own tiny repository rather than a literal `imports: [CoursesModule]`
 * — `CoursesModule` exports no providers today, so this reads the shared
 * table directly, the same established pattern as `lessons`'
 * `ICourseLookupRepository`, `uploads`' `ILessonLookupRepository`, and
 * `students`' `ICourseContentLookupRepository` (dependency-graph.md's edges
 * describe data dependencies, not literal module imports).
 */
export interface ICourseLookupRepository {
  /** Only returns a course that is PUBLISHED and not soft-deleted — draft/archived courses can't be purchased. */
  findPurchasableById(courseId: string): Promise<PurchasableCourse | null>;
}
