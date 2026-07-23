import { PurchaseStatus } from '@prisma/client';
import { CheckoutService } from '../application/services/checkout.service';
import { IPurchaseRepository } from '../domain/repositories/purchase.repository.interface';
import { ICourseLookupRepository } from '../domain/repositories/course-lookup.repository.interface';
import { IPaymentGateway } from '../infrastructure/external/stripe/payment-gateway.interface';
import { AppConfigService } from '../../../config/app-config.service';
import { CourseNotFoundException } from '../domain/exceptions/course-not-found.exception';
import { CourseAlreadyPurchasedException } from '../domain/exceptions/course-already-purchased.exception';

describe('CheckoutService', () => {
  let service: CheckoutService;
  let purchaseRepository: jest.Mocked<IPurchaseRepository>;
  let courseLookupRepository: jest.Mocked<ICourseLookupRepository>;
  let paymentGateway: jest.Mocked<IPaymentGateway>;
  let appConfig: jest.Mocked<AppConfigService>;

  const course = { id: 'course-1', title: 'TypeScript 101', priceCents: 5000 };
  const basePurchase = {
    id: 'purchase-1',
    studentId: 'student-1',
    courseId: 'course-1',
    amountCents: 5000,
    currency: 'usd',
    status: PurchaseStatus.PENDING,
    stripePaymentIntentId: null,
    stripeCheckoutSessionId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    purchaseRepository = {
      findById: jest.fn(),
      hasCompletedPurchase: jest.fn().mockResolvedValue(false),
      createPending: jest.fn().mockResolvedValue(basePurchase),
      attachCheckoutSession: jest.fn(),
      markCompleted: jest.fn(),
      listByStudent: jest.fn(),
    };
    courseLookupRepository = {
      findPurchasableById: jest.fn().mockResolvedValue(course),
    };
    paymentGateway = {
      createCheckoutSession: jest.fn().mockResolvedValue({
        id: 'cs_test_123',
        url: 'https://checkout.stripe.com/cs_test_123',
      }),
      createRefund: jest.fn(),
      parseWebhookEvent: jest.fn(),
    };
    appConfig = {
      frontendUrl: 'http://localhost:3001',
    } as unknown as jest.Mocked<AppConfigService>;

    service = new CheckoutService(
      purchaseRepository,
      courseLookupRepository,
      paymentGateway,
      appConfig,
    );
  });

  it('throws CourseNotFoundException when the course is not purchasable', async () => {
    courseLookupRepository.findPurchasableById.mockResolvedValue(null);

    await expect(
      service.createCheckoutSession('student-1', 'student@example.com', {
        courseId: 'course-1',
      }),
    ).rejects.toThrow(CourseNotFoundException);
    expect(purchaseRepository.createPending).not.toHaveBeenCalled();
  });

  it('throws CourseAlreadyPurchasedException when the student already owns the course', async () => {
    purchaseRepository.hasCompletedPurchase.mockResolvedValue(true);

    await expect(
      service.createCheckoutSession('student-1', 'student@example.com', {
        courseId: 'course-1',
      }),
    ).rejects.toThrow(CourseAlreadyPurchasedException);
    expect(purchaseRepository.createPending).not.toHaveBeenCalled();
  });

  it('creates a pending Purchase, opens a Stripe Checkout Session, and attaches it back', async () => {
    const result = await service.createCheckoutSession(
      'student-1',
      'student@example.com',
      { courseId: 'course-1' },
    );

    expect(purchaseRepository.createPending).toHaveBeenCalledWith({
      studentId: 'student-1',
      courseId: 'course-1',
      amountCents: 5000,
      currency: 'usd',
    });
    expect(paymentGateway.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        purchaseId: 'purchase-1',
        courseTitle: 'TypeScript 101',
        amountCents: 5000,
        currency: 'usd',
        customerEmail: 'student@example.com',
      }),
    );
    expect(purchaseRepository.attachCheckoutSession).toHaveBeenCalledWith(
      'purchase-1',
      'cs_test_123',
    );
    expect(result).toEqual({
      purchaseId: 'purchase-1',
      checkoutSessionId: 'cs_test_123',
      checkoutUrl: 'https://checkout.stripe.com/cs_test_123',
    });
  });
});
