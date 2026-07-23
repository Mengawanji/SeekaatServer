import { PurchaseStatus } from '@prisma/client';
import { StripeWebhookService } from '../application/services/stripe-webhook.service';
import { IPurchaseRepository } from '../domain/repositories/purchase.repository.interface';
import { IPaymentGateway } from '../infrastructure/external/stripe/payment-gateway.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { PurchaseCompletedEvent } from '../domain/events/purchase-completed.event';

describe('StripeWebhookService (exit criterion: idempotent on stripePaymentIntentId)', () => {
  let service: StripeWebhookService;
  let purchaseRepository: jest.Mocked<IPurchaseRepository>;
  let paymentGateway: jest.Mocked<IPaymentGateway>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const completedPurchase = {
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
    paymentGateway = {
      createCheckoutSession: jest.fn(),
      createRefund: jest.fn(),
      parseWebhookEvent: jest.fn(),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    service = new StripeWebhookService(
      purchaseRepository,
      paymentGateway,
      eventPublisher,
    );
  });

  it('ignores event types other than checkout.session.completed', async () => {
    paymentGateway.parseWebhookEvent.mockReturnValue({
      type: 'payment_intent.created',
    });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(purchaseRepository.markCompleted).not.toHaveBeenCalled();
    expect(eventPublisher.publish).not.toHaveBeenCalled();
  });

  it('marks the Purchase COMPLETED and publishes PurchaseCompletedEvent exactly once on first delivery', async () => {
    paymentGateway.parseWebhookEvent.mockReturnValue({
      type: 'checkout.session.completed',
      checkoutSessionCompleted: {
        purchaseId: 'purchase-1',
        checkoutSessionId: 'cs_123',
        paymentIntentId: 'pi_123',
      },
    });
    purchaseRepository.markCompleted.mockResolvedValue({
      purchase: completedPurchase,
      justCompleted: true,
    });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(purchaseRepository.markCompleted).toHaveBeenCalledWith(
      'purchase-1',
      'pi_123',
    );
    expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
    expect(eventPublisher.publish).toHaveBeenCalledWith(
      new PurchaseCompletedEvent('purchase-1', 'student-1', 'course-1'),
    );
  });

  it('does not publish again when the same webhook payload is replayed (exit criterion)', async () => {
    paymentGateway.parseWebhookEvent.mockReturnValue({
      type: 'checkout.session.completed',
      checkoutSessionCompleted: {
        purchaseId: 'purchase-1',
        checkoutSessionId: 'cs_123',
        paymentIntentId: 'pi_123',
      },
    });
    purchaseRepository.markCompleted.mockResolvedValue({
      purchase: completedPurchase,
      justCompleted: false,
    });

    await service.handleWebhook(Buffer.from('{}'), 'sig');

    expect(eventPublisher.publish).not.toHaveBeenCalled();
  });
});
