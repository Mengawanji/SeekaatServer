import { InstructorApprovalStatus, InstructorProfile } from '@prisma/client';

export const INSTRUCTOR_PROFILE_REPOSITORY = Symbol(
  'INSTRUCTOR_PROFILE_REPOSITORY',
);

export interface SubmitInstructorApplicationInput {
  bio?: string;
  headline?: string;
  credentialDocUrl?: string;
}

export interface InstructorApplicationFilters {
  status?: InstructorApprovalStatus;
}

/** `InstructorProfile` row joined with the applicant's identity, for the admin review queue. */
export interface InstructorApplicationWithApplicant extends InstructorProfile {
  applicantEmail: string;
  applicantFirstName: string;
  applicantLastName: string;
}

export interface PaginatedInstructorApplications {
  data: InstructorApplicationWithApplicant[];
  total: number;
}

/**
 * Owns the `InstructorProfile` write path: application submission and the
 * admin approve/reject review flow. Kept separate from the read-only
 * analytics repository (architecture.md §3).
 */
export interface IInstructorProfileRepository {
  findById(id: string): Promise<InstructorProfile | null>;
  findByUserId(userId: string): Promise<InstructorProfile | null>;

  /**
   * Creates a new PENDING application, or — if the caller was previously
   * REJECTED — resubmits by resetting the existing row back to PENDING with
   * the newly supplied fields. Throws `InstructorApplicationPendingException`
   * / `AlreadyApprovedInstructorException` if a PENDING/APPROVED profile
   * already exists for this user.
   */
  submitApplication(
    userId: string,
    input: SubmitInstructorApplicationInput,
  ): Promise<InstructorProfile>;

  findMany(
    filters: InstructorApplicationFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedInstructorApplications>;

  /**
   * Atomically: sets `status = APPROVED`, sets `User.role = INSTRUCTOR`, and
   * writes an `AuditLog(INSTRUCTOR_APPROVED)` row. Throws
   * `InstructorApplicationNotFoundException` / `InstructorApplicationNotPendingException`.
   */
  approve(applicationId: string, actorId: string): Promise<InstructorProfile>;

  /**
   * Atomically: sets `status = REJECTED` with the given reason and writes an
   * `AuditLog(INSTRUCTOR_REJECTED)` row. Throws
   * `InstructorApplicationNotFoundException` / `InstructorApplicationNotPendingException`.
   */
  reject(
    applicationId: string,
    actorId: string,
    reason: string,
  ): Promise<InstructorProfile>;
}
