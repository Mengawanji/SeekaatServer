export const ENROLLMENT_LOOKUP_REPOSITORY = Symbol(
  'ENROLLMENT_LOOKUP_REPOSITORY',
);

/**
 * Minimal read-only view onto `Enrollment` (owned by `students`, Phase 7),
 * kept as `chat`'s own tiny repository rather than a literal
 * `imports: [StudentsModule]` — `StudentsModule` exports no providers for
 * this today, so this reads the shared table directly, the same established
 * pattern as `payments`' `ICourseLookupRepository`, `students`' own
 * `ICourseContentLookupRepository`, etc. (dependency-graph.md's edges
 * describe data dependencies, not literal module imports).
 */
export interface IEnrollmentLookupRepository {
  /** dependency-graph.md: "verify enrollment before allowing chat access". */
  hasActiveEnrollment(studentId: string, courseId: string): Promise<boolean>;
}
