export const INSTRUCTOR_ANALYTICS_REPOSITORY = Symbol(
  'INSTRUCTOR_ANALYTICS_REPOSITORY',
);

export interface InstructorAnalytics {
  totalCourses: number;
  totalEnrollments: number;
  completedEnrollments: number;
  /** `completedEnrollments / totalEnrollments * 100`, rounded to 2dp; 0 when there are no enrollments. */
  completionRate: number;
  /** Sum of `Purchase.amountCents` for COMPLETED purchases across this instructor's courses. */
  revenueCents: number;
  totalEscalations: number;
  openEscalations: number;
}

/**
 * Read-only aggregation query service (architecture.md §3: "instructor
 * analytics ... kept separate from the instructor profile write path").
 * Queries `Course`/`Enrollment`/`Purchase`/`Escalation` directly — those
 * tables already exist per the Phase 0 migration even though the `courses`/
 * `students`/`chat` NestJS modules that will eventually own their write
 * paths are not built yet (dependency-graph.md: `instructors` does not
 * import those modules, it only reads their tables via the shared Prisma
 * client, which is not itself module-owned).
 */
export interface IInstructorAnalyticsRepository {
  getAnalytics(instructorUserId: string): Promise<InstructorAnalytics>;
}
