export const COURSE_CONTENT_LOOKUP_REPOSITORY = Symbol(
  'COURSE_CONTENT_LOOKUP_REPOSITORY',
);

export interface LessonCourseRef {
  id: string;
  courseId: string;
}

/**
 * Minimal read-only view onto `Lesson`/`Section` (owned by `lessons` /
 * `courses`, Phases 4-5), kept as `students`' own tiny repository rather than
 * a literal `imports: [CoursesModule, LessonsModule]` — neither module
 * exports any providers today, so there is nothing to import; this reads the
 * shared tables directly, the same pattern already established by
 * `lessons`' `ICourseLookupRepository` and `uploads`' `ILessonLookupRepository`
 * (dependency-graph.md's edges describe data dependencies, not literal
 * module imports, per established precedent in this codebase).
 */
export interface ICourseContentLookupRepository {
  /** Resolves a lesson to its parent course, for validating a progress/bookmark/note write targets a lesson that actually belongs to the enrollment's course. */
  findLessonCourseRef(lessonId: string): Promise<LessonCourseRef | null>;

  /** Total lessons across all of the course's sections — the denominator for the 100%-completion check. */
  countLessons(courseId: string): Promise<number>;
}
