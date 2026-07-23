import { Inject, Injectable } from '@nestjs/common';
import { RefundStatus } from '@prisma/client';
import {
  type IRefundRepository,
  REFUND_REPOSITORY,
} from '../../domain/repositories/refund.repository.interface';
import {
  type IPaymentGateway,
  PAYMENT_GATEWAY,
} from '../../infrastructure/external/stripe/payment-gateway.interface';
import { RefundNotFoundException } from '../../domain/exceptions/refund-not-found.exception';
import { RefundNotPendingException } from '../../domain/exceptions/refund-not-pending.exception';
import { RefundDecidedEvent } from '../../domain/events/refund-decided.event';
import { EventPublisherService } from '../../../../queues/producers/event-publisher.service';
import { ListRefundRequestsQueryDto } from '../dto/list-refund-requests-query.dto';
import { ListRefundRequestsResponseDto } from '../dto/list-refund-requests-response.dto';
import { RefundResponseDto } from '../dto/refund-response.dto';
import { toRefundResponseDto } from '../mappers/refund.mapper';
import { OffsetPaginationMetaDto } from '../../../../common/base-classes/paginated-response.dto';

/**
 * Admin review queue for `Refund` requests: executes the real Stripe refund
 * on approve. Kept separate from `RefundRequestService`'s student-facing
 * creation path (architecture.md §3).
 */
@Injectable()
export class RefundModerationService {
  constructor(
    @Inject(REFUND_REPOSITORY)
    private readonly refundRepository: IRefundRepository,
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway: IPaymentGateway,
    private readonly eventPublisher: EventPublisherService,
  ) {}

  async listRequests(
    query: ListRefundRequestsQueryDto,
  ): Promise<ListRefundRequestsResponseDto> {
    const { page, limit, status } = query;
    const { data, total } = await this.refundRepository.findMany(
      { status },
      page,
      limit,
    );

    return new ListRefundRequestsResponseDto(
      data.map(toRefundResponseDto),
      new OffsetPaginationMetaDto(page, limit, total),
    );
  }

  async approve(refundId: string, actorId: string): Promise<RefundResponseDto> {
    const refund = await this.refundRepository.findById(refundId);
    if (!refund) {
      throw new RefundNotFoundException();
    }
    // Defensive early check (avoids an unnecessary Stripe call for an
    // already-decided refund) — `IRefundRepository.approve` re-checks this
    // atomically at write time regardless, closing the race window.
    if (refund.status !== RefundStatus.REQUESTED) {
      throw new RefundNotPendingException();
    }
    if (!refund.purchase.stripePaymentIntentId) {
      // A REQUESTED refund can only exist for a COMPLETED purchase, which
      // always has this set by the webhook handler — a real invariant
      // violation, not an expected domain failure.
      throw new Error(
        `Purchase ${refund.purchase.id} has no stripePaymentIntentId`,
      );
    }

    const result = await this.paymentGateway.createRefund(
      refund.purchase.stripePaymentIntentId,
    );
    const updated = await this.refundRepository.approve(
      refundId,
      actorId,
      result.id,
      result.status,
    );

    await this.eventPublisher.publish(
      new RefundDecidedEvent(
        updated.id,
        refund.purchase.id,
        refund.purchase.studentId,
        'APPROVED',
      ),
    );

    return toRefundResponseDto(updated);
  }

  async reject(refundId: string, actorId: string): Promise<RefundResponseDto> {
    const refund = await this.refundRepository.findById(refundId);
    if (!refund) {
      throw new RefundNotFoundException();
    }

    const updated = await this.refundRepository.reject(refundId, actorId);

    await this.eventPublisher.publish(
      new RefundDecidedEvent(
        updated.id,
        refund.purchase.id,
        refund.purchase.studentId,
        'REJECTED',
      ),
    );

    return toRefundResponseDto(updated);
  }
}
