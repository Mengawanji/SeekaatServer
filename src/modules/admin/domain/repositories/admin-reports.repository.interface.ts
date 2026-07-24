export const ADMIN_REPORTS_REPOSITORY = Symbol('ADMIN_REPORTS_REPOSITORY');

export interface AdminReportsOverview {
  totalUsers: number;
  activeCourses: number;
  /** Sum of `Purchase.amountCents` for COMPLETED purchases platform-wide. */
  revenueCents: number;
  openEscalations: number;
}

/**
 * Backs `GET /admin/reports/overview` (api-spec.md). Reads `User`/`Course`/
 * `Purchase`/`Escalation` directly through the shared Prisma client rather
 * than importing `users`/`courses`/`payments`/`chat`'s NestJS modules — the
 * same pattern `instructors`' `IInstructorAnalyticsRepository` established in
 * Phase 3 for cross-module read aggregation (those tables aren't owned by
 * the Prisma client itself, so a narrow, purpose-built read doesn't require
 * an actual module import; see that repository's doc comment). This keeps
 * `admin` at zero real NestJS module dependencies, consistent with how
 * `chat`/`payments` realize their own graph edges in `dependency-graph.md`
 * via narrow `*LookupRepository`s rather than importing the owning module.
 */
export interface IAdminReportsRepository {
  getOverview(): Promise<AdminReportsOverview>;
}
