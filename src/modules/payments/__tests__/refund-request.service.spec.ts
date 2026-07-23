import { PurchaseStatus, RefundStatus } from '@prisma/client';
import { RefundRequestService } from '../application/services/refund-request.service';
import { IPurchaseRepository } from '../domain/repositories/purchase.repository.interface';
import { IRefundRepository } from '../domain/repositories/refund.repository.interface';
import { PurchaseNotFoundException } from '../domain/exceptions/purchase-not-found.exception';
import { PurchaseNotRefundableException } from '../domain/exceptions/purchase-not-refundable.exception';
import { RefundWindowExpiredException } from '../domain/exceptions/refund-window-expired.exception';
import { OwnershipViolationException } from '../../../common/exceptions/ownership-violation.exception';

describe('RefundRequestService', () => {
  let service: RefundRequestService;
  let purchaseRepository: jest.Mocked<IPurchaseRepository>;
  let refundRepository: jest.Mocked<IRefundRepository>;

  function daysAgo(days: number): Date {
    return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  }

  const basePurchase = {
    id: 'purchase-1',
    studentId: 'student-1',
    courseId: 'course-1',
    amountCents: 5000,
    currency: 'usd',
    status: PurchaseStatus.COMPLETED,
    stripePaymentIntentId: 'pi_123',
    stripeCheckoutSessionId: 'cs_123',
    createdAt: daysAgo(1),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    purchaseRepository = {
      findById: jest.fn(),
      hasCompletedPurchase: jest.fn(),
      createPending: jest.fn(),
      attachCheckoutSession: jest.fn(),
      markCompleted: jest.fn(),
      listByStudent: jest.fn(),
    };
    refundRepository = {
      findById: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      approve: jest.fn(),
      reject: jest.fn(),
    };

    service = new RefundRequestService(purchaseRepository, refundRepository);
  });

  it('throws PurchaseNotFoundException when the purchase does not exist', async () => {
    purchaseRepository.findById.mockResolvedValue(null);

    await expect(service.create('purchase-1', 'student-1', {})).rejects.toThrow(
      PurchaseNotFoundException,
    );
    expect(refundRepository.create).not.toHaveBeenCalled();
  });

  it('throws OwnershipViolationException for a non-owning caller', async () => {
    purchaseRepository.findById.mockResolvedValue(basePurchase);

    await expect(
      service.create('purchase-1', 'someone-else', {}),
    ).rejects.toThrow(OwnershipViolationException);
    expect(refundRepository.create).not.toHaveBeenCalled();
  });

  it('throws PurchaseNotRefundableException when the purchase never completed', async () => {
    purchaseRepository.findById.mockResolvedValue({
      ...basePurchase,
      status: PurchaseStatus.PENDING,
    });

    await expect(service.create('purchase-1', 'student-1', {})).rejects.toThrow(
      PurchaseNotRefundableException,
    );
    expect(refundRepository.create).not.toHaveBeenCalled();
  });

  describe('exit criterion: outside the 7-day window returns 422 before any Stripe call', () => {
    it('throws RefundWindowExpiredException for a purchase created 8 days ago', async () => {
      purchaseRepository.findById.mockResolvedValue({
        ...basePurchase,
        createdAt: daysAgo(8),
      });

      await expect(
        service.create('purchase-1', 'student-1', {}),
      ).rejects.toThrow(RefundWindowExpiredException);
      expect(refundRepository.create).not.toHaveBeenCalled();
    });

    it('allows a request for a purchase created within the window', async () => {
      purchaseRepository.findById.mockResolvedValue({
        ...basePurchase,
        createdAt: daysAgo(6),
      });
      refundRepository.create.mockResolvedValue({
        id: 'refund-1',
        purchaseId: 'purchase-1',
        reason: 'changed my mind',
        status: RefundStatus.REQUESTED,
        stripeRefundId: null,
        requestedAt: new Date(),
        processedAt: null,
        reviewedByAdminId: null,
      });

      const result = await service.create('purchase-1', 'student-1', {
        reason: 'changed my mind',
      });

      expect(refundRepository.create).toHaveBeenCalledWith(
        'purchase-1',
        'changed my mind',
      );
      expect(result.id).toBe('refund-1');
    });
  });
});
