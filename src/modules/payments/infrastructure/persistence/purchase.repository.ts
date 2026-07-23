import { Injectable } from '@nestjs/common';
import { Prisma, Purchase, PurchaseStatus } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import {
  CreatePendingPurchaseInput,
  IPurchaseRepository,
  MarkCompletedResult,
  PaginatedPurchases,
} from '../../domain/repositories/purchase.repository.interface';
import { PurchaseNotFoundException } from '../../domain/exceptions/purchase-not-found.exception';

@Injectable()
export class PurchaseRepository implements IPurchaseRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Purchase | null> {
    return this.prisma.purchase.findUnique({ where: { id } });
  }

  async hasCompletedPurchase(
    studentId: string,
    courseId: string,
  ): Promise<boolean> {
    const purchase = await this.prisma.purchase.findFirst({
      where: { studentId, courseId, status: PurchaseStatus.COMPLETED },
      select: { id: true },
    });
    return !!purchase;
  }

  createPending(input: CreatePendingPurchaseInput): Promise<Purchase> {
    return this.prisma.purchase.create({
      data: {
        studentId: input.studentId,
        courseId: input.courseId,
        amountCents: input.amountCents,
        currency: input.currency,
      },
    });
  }

  attachCheckoutSession(
    purchaseId: string,
    checkoutSessionId: string,
  ): Promise<Purchase> {
    return this.prisma.purchase.update({
      where: { id: purchaseId },
      data: { stripeCheckoutSessionId: checkoutSessionId },
    });
  }

  async markCompleted(
    purchaseId: string,
    stripePaymentIntentId: string,
  ): Promise<MarkCompletedResult> {
    const purchase = await this.findById(purchaseId);
    if (!purchase) {
      throw new PurchaseNotFoundException();
    }
    if (purchase.status === PurchaseStatus.COMPLETED) {
      // Sequential webhook replay (implementation-plan.md's Phase 8 exit
      // criterion) — idempotent no-op, not an error.
      return { purchase, justCompleted: false };
    }

    try {
      const updated = await this.prisma.purchase.update({
        where: { id: purchaseId },
        data: { status: PurchaseStatus.COMPLETED, stripePaymentIntentId },
      });
      return { purchase: updated, justCompleted: true };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Genuinely concurrent redelivery raced past the status check above
        // and lost on `stripePaymentIntentId`'s unique constraint — the
        // winner already completed it.
        const existing = await this.findById(purchaseId);
        if (existing) {
          return { purchase: existing, justCompleted: false };
        }
      }
      throw error;
    }
  }

  async listByStudent(
    studentId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedPurchases> {
    const [data, total] = await this.prisma.$transaction([
      this.prisma.purchase.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.purchase.count({ where: { studentId } }),
    ]);

    return { data, total };
  }
}
