import { PurchaseStatus } from '@prisma/client';
import { PurchaseService } from '../application/services/purchase.service';
import { IPurchaseRepository } from '../domain/repositories/purchase.repository.interface';

describe('PurchaseService', () => {
  let service: PurchaseService;
  let purchaseRepository: jest.Mocked<IPurchaseRepository>;

  beforeEach(() => {
    purchaseRepository = {
      findById: jest.fn(),
      hasCompletedPurchase: jest.fn(),
      createPending: jest.fn(),
      attachCheckoutSession: jest.fn(),
      markCompleted: jest.fn(),
      listByStudent: jest.fn(),
    };

    service = new PurchaseService(purchaseRepository);
  });

  it("paginates the student's purchase history", async () => {
    purchaseRepository.listByStudent.mockResolvedValue({
      data: [
        {
          id: 'purchase-1',
          studentId: 'student-1',
          courseId: 'course-1',
          amountCents: 5000,
          currency: 'usd',
          status: PurchaseStatus.COMPLETED,
          stripePaymentIntentId: 'pi_123',
          stripeCheckoutSessionId: 'cs_123',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      total: 1,
    });

    const result = await service.listMine('student-1', { page: 1, limit: 20 });

    expect(purchaseRepository.listByStudent).toHaveBeenCalledWith(
      'student-1',
      1,
      20,
    );
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });
});
