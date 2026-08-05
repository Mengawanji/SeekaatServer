import { CourseStatus } from '@prisma/client';

export const COURSE_LOOKUP_REPOSITORY = Symbol('COURSE_LOOKUP_REPOSITORY');

export interface CourseLookup {
  id: string;
  instructorId: string;
  status: CourseStatus;
}

/**
 * Minimal read-only view onto `Course`, owned by `courses` (Phase 4). Kept
 * as its own tiny repository — rather than a literal `imports: [CoursesModule]`
 * — the same way `instructors`' analytics and `courses`' own review
 * eligibility check each read a shared table directly instead of importing
 * another module's NestJS providers (dependency-graph.md's edges describe
 * data dependencies, not literal module imports, per established precedent
 * in this codebase).
 */
export interface ICourseLookupRepository {
  findById(courseId: string): Promise<CourseLookup | null>;
}
