export const COURSE_LOOKUP_REPOSITORY = Symbol('COURSE_LOOKUP_REPOSITORY');

export interface ChatCourseRef {
  id: string;
  title: string;
  instructorId: string;
}

/** Minimal read-only view onto `Course` (owned by `courses`, Phase 4) — same tiny-repository pattern as `IEnrollmentLookupRepository` above. */
export interface ICourseLookupRepository {
  findPublishedById(courseId: string): Promise<ChatCourseRef | null>;
}
