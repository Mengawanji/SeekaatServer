export const USER_LOOKUP_REPOSITORY = Symbol('USER_LOOKUP_REPOSITORY');

export interface NotificationRecipient {
  email: string;
  firstName: string;
}

/**
 * `notifications` has zero module dependencies (dependency-graph.md) — it
 * cannot import `users`' repository to resolve a recipient's email for the
 * email-delivery channel. Same "each module reads/derives what it needs
 * directly" pattern already used by `ai`'s `ICourseLessonLookupRepository`
 * and `chat`'s `ICourseLookupRepository`/`IEnrollmentLookupRepository`: a
 * narrow, module-local read interface backed by a direct Prisma query, not
 * a cross-module import.
 */
export interface IUserLookupRepository {
  findRecipientById(userId: string): Promise<NotificationRecipient | null>;
}
