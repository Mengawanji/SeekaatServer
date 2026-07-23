import { Enrollment } from '@prisma/client';

export const ENROLLMENT_REPOSITORY = Symbol('ENROLLMENT_REPOSITORY');

export interface CourseSummary {
  id: string;
  title: string;
  slug: string;
  thumbnailUrl: string | null;
}

export interface EnrollmentWithCourse extends Enrollment {
  course: CourseSummary;
}

export interface PaginatedEnrollments {
  data: EnrollmentWithCourse[];
  total: number;
}

export interface CreateFromPurchaseInput {
  studentId: string;
  courseId: string;
  purchaseId: string;
}

export interface EnrollmentCertificateContext {
  studentId: string;
  courseId: string;
  studentName: string;
  courseTitle: string;
}

export interface IEnrollmentRepository {
  findById(id: string): Promise<Enrollment | null>;

  listByStudent(
    studentId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedEnrollments>;

  /**
   * Consumes `PurchaseCompletedEvent` (dependency-graph.md). Idempotent on
   * `Enrollment.purchaseId`'s unique constraint — a redelivered event (at-
   * least-once RabbitMQ delivery) returns the already-created row instead of
   * throwing.
   */
  createFromPurchase(input: CreateFromPurchaseInput): Promise<Enrollment>;

  /** Joined student name + course title, used to render the certificate PDF. */
  findCertificateContext(
    enrollmentId: string,
  ): Promise<EnrollmentCertificateContext | null>;
}
