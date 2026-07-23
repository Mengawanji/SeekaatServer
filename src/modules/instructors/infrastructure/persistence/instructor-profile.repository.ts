import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  InstructorApprovalStatus,
  InstructorProfile,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  IInstructorProfileRepository,
  InstructorApplicationFilters,
  InstructorApplicationWithApplicant,
  PaginatedInstructorApplications,
  SubmitInstructorApplicationInput,
} from '../../domain/repositories/instructor-profile.repository.interface';
import { InstructorApplicationNotFoundException } from '../../domain/exceptions/instructor-application-not-found.exception';
import { InstructorApplicationNotPendingException } from '../../domain/exceptions/instructor-application-not-pending.exception';
import { InstructorApplicationPendingException } from '../../domain/exceptions/instructor-application-pending.exception';
import { AlreadyApprovedInstructorException } from '../../domain/exceptions/already-approved-instructor.exception';

/** Polymorphic AuditLog.targetType — see database-schema.md §1. */
const AUDIT_TARGET_TYPE_USER = 'User';

@Injectable()
export class InstructorProfileRepository implements IInstructorProfileRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<InstructorProfile | null> {
    return this.prisma.instructorProfile.findUnique({ where: { id } });
  }

  findByUserId(userId: string): Promise<InstructorProfile | null> {
    return this.prisma.instructorProfile.findUnique({ where: { userId } });
  }

  async submitApplication(
    userId: string,
    input: SubmitInstructorApplicationInput,
  ): Promise<InstructorProfile> {
    const existing = await this.findByUserId(userId);

    if (existing) {
      if (existing.status === InstructorApprovalStatus.PENDING) {
        throw new InstructorApplicationPendingException();
      }
      if (existing.status === InstructorApprovalStatus.APPROVED) {
        throw new AlreadyApprovedInstructorException();
      }

      // Previously REJECTED — allow resubmission with fresh review state.
      return this.prisma.instructorProfile.update({
        where: { userId },
        data: {
          bio: input.bio,
          headline: input.headline,
          credentialDocUrl: input.credentialDocUrl,
          status: InstructorApprovalStatus.PENDING,
          reviewedByAdminId: null,
          reviewedAt: null,
          rejectionReason: null,
        },
      });
    }

    return this.prisma.instructorProfile.create({
      data: {
        userId,
        bio: input.bio,
        headline: input.headline,
        credentialDocUrl: input.credentialDocUrl,
      },
    });
  }

  async findMany(
    filters: InstructorApplicationFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedInstructorApplications> {
    const where = { status: filters.status };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.instructorProfile.findMany({
        where,
        include: { user: true },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.instructorProfile.count({ where }),
    ]);

    const data: InstructorApplicationWithApplicant[] = rows.map((row) => ({
      ...row,
      applicantEmail: row.user.email,
      applicantFirstName: row.user.firstName,
      applicantLastName: row.user.lastName,
    }));

    return { data, total };
  }

  async approve(
    applicationId: string,
    actorId: string,
  ): Promise<InstructorProfile> {
    const application = await this.assertPending(applicationId);

    const [updated] = await this.prisma.$transaction([
      this.prisma.instructorProfile.update({
        where: { id: applicationId },
        data: {
          status: InstructorApprovalStatus.APPROVED,
          reviewedByAdminId: actorId,
          reviewedAt: new Date(),
        },
      }),
      this.prisma.user.update({
        where: { id: application.userId },
        data: { role: Role.INSTRUCTOR },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.INSTRUCTOR_APPROVED,
          actorId,
          targetId: application.userId,
          targetType: AUDIT_TARGET_TYPE_USER,
          metadata: { instructorProfileId: applicationId },
        },
      }),
    ]);

    return updated;
  }

  async reject(
    applicationId: string,
    actorId: string,
    reason: string,
  ): Promise<InstructorProfile> {
    const application = await this.assertPending(applicationId);

    const [updated] = await this.prisma.$transaction([
      this.prisma.instructorProfile.update({
        where: { id: applicationId },
        data: {
          status: InstructorApprovalStatus.REJECTED,
          reviewedByAdminId: actorId,
          reviewedAt: new Date(),
          rejectionReason: reason,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.INSTRUCTOR_REJECTED,
          actorId,
          targetId: application.userId,
          targetType: AUDIT_TARGET_TYPE_USER,
          metadata: { instructorProfileId: applicationId, reason },
        },
      }),
    ]);

    return updated;
  }

  private async assertPending(
    applicationId: string,
  ): Promise<InstructorProfile> {
    const application = await this.findById(applicationId);
    if (!application) {
      throw new InstructorApplicationNotFoundException();
    }
    if (application.status !== InstructorApprovalStatus.PENDING) {
      throw new InstructorApplicationNotPendingException();
    }
    return application;
  }
}
