import { Injectable } from '@nestjs/common';
import { CourseStatus, EscalationStatus, PurchaseStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  AdminReportsOverview,
  IAdminReportsRepository,
} from '../../domain/repositories/admin-reports.repository.interface';

@Injectable()
export class AdminReportsRepository implements IAdminReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(): Promise<AdminReportsOverview> {
    const [totalUsers, activeCourses, revenueAgg, openEscalations] =
      await Promise.all([
        this.prisma.user.count({ where: { deletedAt: null } }),
        this.prisma.course.count({
          where: { status: CourseStatus.PUBLISHED, deletedAt: null },
        }),
        this.prisma.purchase.aggregate({
          where: { status: PurchaseStatus.COMPLETED },
          _sum: { amountCents: true },
        }),
        this.prisma.escalation.count({
          where: { status: EscalationStatus.OPEN },
        }),
      ]);

    return {
      totalUsers,
      activeCourses,
      revenueCents: revenueAgg._sum.amountCents ?? 0,
      openEscalations,
    };
  }
}
