export const COURSE_LESSON_LOOKUP_REPOSITORY = Symbol(
  'COURSE_LESSON_LOOKUP_REPOSITORY',
);

export interface LessonContent {
  id: string;
  courseId: string;
  textContent: string | null;
  /** `Asset.transcriptText` for every asset on this lesson — same parts list `lessons`' `computeContentHash` hashes over. */
  transcripts: string[];
}

/**
 * "Tiny lookup repository" reading `Lesson`/`Section`/`Asset` directly via
 * Prisma — the same pattern `chat` used for `IEnrollmentLookupRepository`/
 * `ICourseLookupRepository` (Phase 9). `ai` has zero NestJS module
 * dependencies (dependency-graph.md), so it cannot `imports: [LessonsModule]`
 * to get this data; it reads the tables it needs directly instead.
 */
export interface ICourseLessonLookupRepository {
  /** Scopes a retrieval query to "every lesson in this course" (architecture.md §6.2). */
  findLessonIdsByCourse(courseId: string): Promise<string[]>;

  findLessonContent(lessonId: string): Promise<LessonContent | null>;

  /** Every lesson's content in a course — bulk-embed on first publish (`CoursePublishDecidedEvent`). */
  findLessonsContentByCourse(courseId: string): Promise<LessonContent[]>;
}
