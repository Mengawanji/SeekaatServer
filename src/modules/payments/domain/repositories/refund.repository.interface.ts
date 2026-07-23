import { Refund, RefundStatus } from '@prisma/client';

export const REFUND_REPOSITORY = Symbol('REFUND_REPOSITORY');

export interface RefundPurchaseRef {
  id: string;
  studentId: string;
  courseId: string;
  stripePaymentIntentId: string | null;
  amountCents: number;
}

export interface RefundWithPurchase extends Refund {
  purchase: RefundPurchaseRef;
}

export interface RefundFilters {
  status?: RefundStatus;
}

export interface PaginatedRefunds {
  data: RefundWithPurchase[];
  total: number;
}

export interface IRefundRepository {
  findById(id: string): Promise<RefundWithPurchase | null>;

  /** Throws `RefundAlreadyRequestedException` on `Refund.purchaseId`'s unique constraint. */
  create(purchaseId: string, reason: string | undefined): Promise<Refund>;

  findMany(
    filters: RefundFilters,
    page: number,
    limit: number,
  ): Promise<PaginatedRefunds>;

  /**
   * Atomically: sets `Refund.status` to `PROCESSED` (when `stripeStatus` is
   * Stripe's `'succeeded'`) or `APPROVED` otherwise (async-settling refund
   * methods, e.g. bank transfers), stores `stripeRefundId` and
   * `reviewedByAdminId`; sets `Purchase.status = REFUNDED` only once
   * `PROCESSED`; writes `AuditLog(REFUND_APPROVED)` unconditionally (the
   * admin's decision, not the settlement state, is what's audited — see
   * database-schema.md's `AuditAction` enum, which has no separate
   * `REFUND_PROCESSED` action). Throws `RefundNotFoundException` /
   * `RefundNotPendingException`.
   */
  approve(
    refundId: string,
    actorId: string,
    stripeRefundId: string,
    stripeStatus: string,
  ): Promise<Refund>;

  /**
   * Atomically: sets `Refund.status = REJECTED`, writes
   * `AuditLog(REFUND_REJECTED)`. Throws `RefundNotFoundException` /
   * `RefundNotPendingException`.
   */
  reject(refundId: string, actorId: string): Promise<Refund>;
}
