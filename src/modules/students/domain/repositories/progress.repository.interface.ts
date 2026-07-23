import { Progress } from '@prisma/client';

export const PROGRESS_REPOSITORY = Symbol('PROGRESS_REPOSITORY');

export interface UpsertProgressInput {
  enrollmentId: string;
  lessonId: string;
  isCompleted?: boolean;
  lastPositionSec?: number;
}

export interface ProgressUpsertResult {
  progress: Progress;
  /**
   * True exactly when this call transitioned `Enrollment.completedAt` from
   * null to set — i.e. this was the last incomplete lesson
   * (implementation-plan.md's Phase 7 exit criterion). Never true twice for
   * the same enrollment.
   */
  justCompletedEnrollment: boolean;
}

/**
 * Owns the `Progress` write path plus the transactional completion check
 * (coding-standards.md §2: "lesson progress update + certificate issuance
 * check" must be transactional). `Enrollment` and `Progress` are both part
 * of the same `Learning` aggregate (architecture.md §4), so this repository
 * is allowed to touch both tables in one `$transaction` — it does not create
 * the `Certificate` itself, that's `ICertificateRepository`'s job, kept out
 * of the DB transaction since it requires external I/O (PDF generation + S3
 * upload) that must never happen inside an open Prisma transaction.
 */
export interface IProgressRepository {
  findByEnrollment(enrollmentId: string): Promise<Progress[]>;

  /**
   * Upserts the `(enrollmentId, lessonId)` row and, within the same
   * transaction, re-counts completed lessons against `totalLessons` (derived
   * by the caller from `courses`/`lessons` tables). Stamps
   * `Enrollment.completedAt` when the count reaches 100% for the first time.
   */
  upsertAndCheckCompletion(
    input: UpsertProgressInput,
    totalLessons: number,
  ): Promise<ProgressUpsertResult>;
}
