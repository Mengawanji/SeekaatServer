import { RefundStatus } from '@prisma/client';
import { RefundModerationService } from '../application/services/refund-moderation.service';
import { IRefundRepository } from '../domain/repositories/refund.repository.interface';
import { IPaymentGateway } from '../infrastructure/external/stripe/payment-gateway.interface';
import { EventPublisherService } from '../../../queues/producers/event-publisher.service';
import { RefundDecidedEvent } from '../domain/events/refund-decided.event';
import { RefundNotFoundException } from '../domain/exceptions/refund-not-found.exception';
import { RefundNotPendingException } from '../domain/exceptions/refund-not-pending.exception';

describe('RefundModerationService', () => {
  let service: RefundModerationService;
  let refundRepository: jest.Mocked<IRefundRepository>;
  let paymentGateway: jest.Mocked<IPaymentGateway>;
  let eventPublisher: jest.Mocked<EventPublisherService>;

  const requestedRefund = {
    id: 'refund-1',
    purchaseId: 'purchase-1',
    reason: 'changed my mind',
    status: RefundStatus.REQUESTED,
    stripeRefundId: null,
    requestedAt: new Date(),
    processedAt: null,
    reviewedByAdminId: null,
    purchase: {
      id: 'purchase-1',
      studentId: 'student-1',
      courseId: 'course-1',
      stripePaymentIntentId: 'pi_123',
      amountCents: 5000,
    },
  };

  beforeEach(() => {
    refundRepository = {
      findById: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      approve: jest.fn(),
      reject: jest.fn(),
    };
    paymentGateway = {
      createCheckoutSession: jest.fn(),
      createRefund: jest.fn(),
      parseWebhookEvent: jest.fn(),
    };
    eventPublisher = {
      publish: jest.fn(),
    } as unknown as jest.Mocked<EventPublisherService>;

    service = new RefundModerationService(
      refundRepository,
      paymentGateway,
      eventPublisher,
    );
  });

  describe('listRequests', () => {
    it('paginates refund requests, forwarding the status filter', async () => {
      refundRepository.findMany.mockResolvedValue({
        data: [requestedRefund],
        total: 1,
      });

      const result = await service.listRequests({
        page: 1,
        limit: 20,
        status: RefundStatus.REQUESTED,
      });

      expect(refundRepository.findMany).toHaveBeenCalledWith(
        { status: RefundStatus.REQUESTED },
        1,
        20,
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });
  });

  describe('approve', () => {
    it('throws RefundNotFoundException when the refund does not exist', async () => {
      refundRepository.findById.mockResolvedValue(null);

      await expect(service.approve('refund-1', 'admin-1')).rejects.toThrow(
        RefundNotFoundException,
      );
      expect(paymentGateway.createRefund).not.toHaveBeenCalled();
    });

    it('throws RefundNotPendingException without calling Stripe when already decided', async () => {
      refundRepository.findById.mockResolvedValue({
        ...requestedRefund,
        status: RefundStatus.REJECTED,
      });

      await expect(service.approve('refund-1', 'admin-1')).rejects.toThrow(
        RefundNotPendingException,
      );
      expect(paymentGateway.createRefund).not.toHaveBeenCalled();
    });

    it('calls Stripe, persists the result, and publishes RefundDecidedEvent(APPROVED) exactly once', async () => {
      refundRepository.findById.mockResolvedValue(requestedRefund);
      paymentGateway.createRefund.mockResolvedValue({
        id: 're_123',
        status: 'succeeded',
      });
      refundRepository.approve.mockResolvedValue({
        ...requestedRefund,
        status: RefundStatus.PROCESSED,
        stripeRefundId: 're_123',
        processedAt: new Date(),
        reviewedByAdminId: 'admin-1',
      });

      const result = await service.approve('refund-1', 'admin-1');

      expect(paymentGateway.createRefund).toHaveBeenCalledWith('pi_123');
      expect(refundRepository.approve).toHaveBeenCalledWith(
        'refund-1',
        'admin-1',
        're_123',
        'succeeded',
      );
      expect(eventPublisher.publish).toHaveBeenCalledTimes(1);
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new RefundDecidedEvent(
          'refund-1',
          'purchase-1',
          'student-1',
          'APPROVED',
        ),
      );
      expect(result.status).toBe(RefundStatus.PROCESSED);
    });
  });

  describe('reject', () => {
    it('throws RefundNotFoundException when the refund does not exist', async () => {
      refundRepository.findById.mockResolvedValue(null);

      await expect(service.reject('refund-1', 'admin-1')).rejects.toThrow(
        RefundNotFoundException,
      );
    });

    it('rejects without calling Stripe and publishes RefundDecidedEvent(REJECTED)', async () => {
      refundRepository.findById.mockResolvedValue(requestedRefund);
      refundRepository.reject.mockResolvedValue({
        ...requestedRefund,
        status: RefundStatus.REJECTED,
        reviewedByAdminId: 'admin-1',
      });

      const result = await service.reject('refund-1', 'admin-1');

      expect(paymentGateway.createRefund).not.toHaveBeenCalled();
      expect(refundRepository.reject).toHaveBeenCalledWith(
        'refund-1',
        'admin-1',
      );
      expect(eventPublisher.publish).toHaveBeenCalledWith(
        new RefundDecidedEvent(
          'refund-1',
          'purchase-1',
          'student-1',
          'REJECTED',
        ),
      );
      expect(result.status).toBe(RefundStatus.REJECTED);
    });
  });
});
