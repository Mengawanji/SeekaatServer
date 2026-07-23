import { Certificate } from '@prisma/client';
import { CourseSummary } from './enrollment.repository.interface';

export const CERTIFICATE_REPOSITORY = Symbol('CERTIFICATE_REPOSITORY');

export interface CreateCertificateInput {
  enrollmentId: string;
  verificationCode: string;
  pdfUrl: string;
}

export interface CertificateWithCourse extends Certificate {
  course: CourseSummary;
}

export interface PaginatedCertificates {
  data: CertificateWithCourse[];
  total: number;
}

export interface CertificateVerification {
  verificationCode: string;
  pdfUrl: string;
  issuedAt: Date;
  studentName: string;
  courseTitle: string;
}

export interface EnrollmentMissingCertificate {
  enrollmentId: string;
}

export interface ICertificateRepository {
  findByEnrollmentId(enrollmentId: string): Promise<Certificate | null>;

  /** Public verification lookup (`GET /certificates/verify/:code`, 🌐 no auth) — joins through to student name + course title. */
  findByVerificationCode(code: string): Promise<CertificateVerification | null>;

  listByStudent(
    studentId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedCertificates>;

  /**
   * Idempotent on `Certificate.enrollmentId`'s unique constraint — a
   * concurrent double-trigger of certificate issuance (implementation-plan.md's
   * Phase 7 exit criterion: "exactly one Certificate, idempotently") returns
   * the already-created row instead of throwing.
   */
  create(input: CreateCertificateInput): Promise<Certificate>;

  /**
   * Safety-net sweep query (`jobs/certificate-issuance/`, folder-structure.md)
   * — enrollments whose `completedAt` is set but that have no `Certificate`
   * row yet, e.g. because the process crashed between the transactional
   * completion write and the (necessarily non-transactional, external-I/O)
   * PDF generation/upload step.
   */
  findCompletedWithoutCertificate(
    limit: number,
  ): Promise<EnrollmentMissingCertificate[]>;
}
