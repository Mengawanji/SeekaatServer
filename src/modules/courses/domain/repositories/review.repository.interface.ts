import { Review } from '@prisma/client';

export const REVIEW_REPOSITORY = Symbol('REVIEW_REPOSITORY');

export interface CreateReviewInput {
  rating: number;
  comment?: string;
}

export interface PaginatedReviews {
  data: Review[];
  nextCursor: string | null;
}

export interface IReviewRepository {
  /** A completed `Purchase` or an `Enrollment` row for (studentId, courseId) — either is sufficient (api-spec.md). */
  hasPurchaseOrEnrollment(
    studentId: string,
    courseId: string,
  ): Promise<boolean>;

  /** Throws `ReviewAlreadyExistsException` on the `(courseId, studentId)` unique constraint. */
  create(
    courseId: string,
    studentId: string,
    input: CreateReviewInput,
  ): Promise<Review>;

  findByCourse(
    courseId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<PaginatedReviews>;

  findById(id: string): Promise<Review | null>;

  /** Soft delete (`deletedAt`); writes `AuditLog(REVIEW_REMOVED)` atomically. Throws `ReviewNotFoundException`. */
  softDelete(id: string, actorId: string): Promise<Review>;
}
