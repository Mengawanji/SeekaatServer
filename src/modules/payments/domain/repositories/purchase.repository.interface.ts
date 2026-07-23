import { Purchase } from '@prisma/client';

export const PURCHASE_REPOSITORY = Symbol('PURCHASE_REPOSITORY');

export interface CreatePendingPurchaseInput {
  studentId: string;
  courseId: string;
  amountCents: number;
  currency: string;
}

export interface PaginatedPurchases {
  data: Purchase[];
  total: number;
}

export interface MarkCompletedResult {
  purchase: Purchase;
  /** False when this call was a replayed webhook against an already-COMPLETED purchase (idempotent no-op). */
  justCompleted: boolean;
}

export interface IPurchaseRepository {
  findById(id: string): Promise<Purchase | null>;

  /** A COMPLETED purchase already exists for (studentId, courseId) — blocks starting a duplicate checkout. */
  hasCompletedPurchase(studentId: string, courseId: string): Promise<boolean>;

  createPending(input: CreatePendingPurchaseInput): Promise<Purchase>;

  attachCheckoutSession(
    purchaseId: string,
    checkoutSessionId: string,
  ): Promise<Purchase>;

  /**
   * Idempotent `PENDING → COMPLETED` transition, keyed on `stripePaymentIntentId`'s
   * unique constraint (implementation-plan.md's Phase 8 exit criterion:
   * replaying the same webhook payload twice does not create a duplicate
   * `Purchase`). Throws `PurchaseNotFoundException` if `purchaseId` (from the
   * webhook's `metadata.purchaseId`) doesn't resolve to a real row.
   */
  markCompleted(
    purchaseId: string,
    stripePaymentIntentId: string,
  ): Promise<MarkCompletedResult>;

  listByStudent(
    studentId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedPurchases>;
}
