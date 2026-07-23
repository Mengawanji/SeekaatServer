import { Injectable } from '@nestjs/common';
import { EscalationStatus, PurchaseStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  IInstructorAnalyticsRepository,
  InstructorAnalytics,
} from '../../domain/repositories/instructor-analytics.repository.interface';

@Injectable()
export class InstructorAnalyticsRepository implements IInstructorAnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getAnalytics(instructorUserId: string): Promise<InstructorAnalytics> {
    const courses = await this.prisma.course.findMany({
      where: { instructorId: instructorUserId },
      select: { id: true },
    });
    const courseIds = courses.map((course) => course.id);

    if (courseIds.length === 0) {
      return {
        totalCourses: 0,
        totalEnrollments: 0,
        completedEnrollments: 0,
        completionRate: 0,
        revenueCents: 0,
        totalEscalations: 0,
        openEscalations: 0,
      };
    }

    const [
      totalEnrollments,
      completedEnrollments,
      revenueAgg,
      totalEscalations,
      openEscalations,
    ] = await Promise.all([
      this.prisma.enrollment.count({
        where: { courseId: { in: courseIds } },
      }),
      this.prisma.enrollment.count({
        where: { courseId: { in: courseIds }, completedAt: { not: null } },
      }),
      this.prisma.purchase.aggregate({
        where: {
          courseId: { in: courseIds },
          status: PurchaseStatus.COMPLETED,
        },
        _sum: { amountCents: true },
      }),
      // Escalation.instructorId is denormalized from Course.instructorId
      // (database-schema.md §1) so this doesn't need a courseId join.
      this.prisma.escalation.count({
        where: { instructorId: instructorUserId },
      }),
      this.prisma.escalation.count({
        where: {
          instructorId: instructorUserId,
          status: EscalationStatus.OPEN,
        },
      }),
    ]);

    return {
      totalCourses: courseIds.length,
      totalEnrollments,
      completedEnrollments,
      completionRate:
        totalEnrollments === 0
          ? 0
          : Math.round((completedEnrollments / totalEnrollments) * 10000) / 100,
      revenueCents: revenueAgg._sum.amountCents ?? 0,
      totalEscalations,
      openEscalations,
    };
  }
}
