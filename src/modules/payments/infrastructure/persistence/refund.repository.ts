import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  Prisma,
  Refund,
  RefundStatus,
  PurchaseStatus,
} from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  IRefundRepository,
  PaginatedRefunds,
  RefundFilters,
  RefundWithPurchase,
} from '../../domain/repositories/refund.repository.interface';
import { RefundAlreadyRequestedException } from '../../domain/exceptions/refund-already-requested.exception';
import { RefundNotFoundException } from '../../domain/exceptions/refund-not-found.exception';
import { RefundNotPendingException } from '../../domain/exceptions/refund-not-pending.exception';

/** Polymorphic AuditLog.targetType — see database-schema.md §1. */
const AUDIT_TARGET_TYPE_REFUND = 'Refund';

const PURCHASE_REF_SELECT = {
  id: true,
  studentId: true,
  courseId: true,
  stripePaymentIntentId: true,
  amountCents: true,
};

@Injectable()
export class RefundRepository implements IRefundRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<RefundWithPurchase | null> {
    return this.prisma.refund.findUnique({
      where: { id },
      include: { purchase: { select: PURCHASE_REF_SELECT } },
    });
  }

  async create(
    purchaseId: string,
    reason: string | undefined,
  ): Promise<Refund> {
    try {
      return await this.prisma.refund.create({ data: { purchaseId, reason } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new RefundAlreadyRequestedException();
      }
      throw error;
    }
  }

  async findMany(
    filters: RefundFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedRefunds> {
    const where: Prisma.RefundWhereInput = { status: filters.status };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.refund.findMany({
        where,
        include: { purchase: { select: PURCHASE_REF_SELECT } },
        orderBy: { requestedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.refund.count({ where }),
    ]);

    return { data, total };
  }

  async approve(
    refundId: string,
    actorId: string,
    stripeRefundId: string,
    stripeStatus: string,
  ): Promise<Refund> {
    const refund = await this.assertPending(refundId);
    const isProcessed = stripeStatus === 'succeeded';
    const refundUpdateData = {
      status: isProcessed ? RefundStatus.PROCESSED : RefundStatus.APPROVED,
      stripeRefundId,
      reviewedByAdminId: actorId,
      processedAt: isProcessed ? new Date() : null,
    };
    const auditLogCreate = this.prisma.auditLog.create({
      data: {
        action: AuditAction.REFUND_APPROVED,
        actorId,
        targetId: refundId,
        targetType: AUDIT_TARGET_TYPE_REFUND,
        metadata: {
          purchaseId: refund.purchaseId,
          stripeRefundId,
          stripeStatus,
        },
      },
    });

    if (isProcessed) {
      const [updated] = await this.prisma.$transaction([
        this.prisma.refund.update({
          where: { id: refundId },
          data: refundUpdateData,
        }),
        this.prisma.purchase.update({
          where: { id: refund.purchaseId },
          data: { status: PurchaseStatus.REFUNDED },
        }),
        auditLogCreate,
      ]);
      return updated;
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.refund.update({
        where: { id: refundId },
        data: refundUpdateData,
      }),
      auditLogCreate,
    ]);
    return updated;
  }

  async reject(refundId: string, actorId: string): Promise<Refund> {
    const refund = await this.assertPending(refundId);

    const [updated] = await this.prisma.$transaction([
      this.prisma.refund.update({
        where: { id: refundId },
        data: { status: RefundStatus.REJECTED, reviewedByAdminId: actorId },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.REFUND_REJECTED,
          actorId,
          targetId: refundId,
          targetType: AUDIT_TARGET_TYPE_REFUND,
          metadata: { purchaseId: refund.purchaseId },
        },
      }),
    ]);

    return updated;
  }

  private async assertPending(refundId: string): Promise<Refund> {
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
    });
    if (!refund) {
      throw new RefundNotFoundException();
    }
    if (refund.status !== RefundStatus.REQUESTED) {
      throw new RefundNotPendingException();
    }
    return refund;
  }
}
