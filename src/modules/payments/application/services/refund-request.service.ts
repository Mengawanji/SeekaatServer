import { Inject, Injectable } from '@nestjs/common';
import { PurchaseStatus } from '@prisma/client';
import {
  type IPurchaseRepository,
  PURCHASE_REPOSITORY,
} from '../../domain/repositories/purchase.repository.interface';
import {
  type IRefundRepository,
  REFUND_REPOSITORY,
} from '../../domain/repositories/refund.repository.interface';
import { PurchaseNotFoundException } from '../../domain/exceptions/purchase-not-found.exception';
import { PurchaseNotRefundableException } from '../../domain/exceptions/purchase-not-refundable.exception';
import { RefundWindowExpiredException } from '../../domain/exceptions/refund-window-expired.exception';
import { OwnershipViolationException } from '../../../../common/exceptions/ownership-violation.exception';
import { REFUND_WINDOW_MS } from '../constants/refund-window.constant';
import { CreateRefundRequestDto } from '../dto/create-refund-request.dto';
import { RefundResponseDto } from '../dto/refund-response.dto';
import { toRefundResponseDto } from '../mappers/refund.mapper';

/**
 * `POST /payments/:purchaseId/refund-request` — student-facing creation
 * path. Kept separate from `RefundModerationService`'s admin review path
 * (architecture.md §3's "kept separate" pattern, mirrored from
 * `courses`/`instructors`).
 */
@Injectable()
export class RefundRequestService {
  constructor(
    @Inject(PURCHASE_REPOSITORY)
    private readonly purchaseRepository: IPurchaseRepository,
    @Inject(REFUND_REPOSITORY)
    private readonly refundRepository: IRefundRepository,
  ) {}

  async create(
    purchaseId: string,
    studentId: string,
    dto: CreateRefundRequestDto,
  ): Promise<RefundResponseDto> {
    const purchase = await this.purchaseRepository.findById(purchaseId);
    if (!purchase) {
      throw new PurchaseNotFoundException();
    }
    if (purchase.studentId !== studentId) {
      throw new OwnershipViolationException();
    }
    if (purchase.status !== PurchaseStatus.COMPLETED) {
      throw new PurchaseNotRefundableException();
    }

    // implementation-plan.md's Phase 8 exit criterion: this check — and the
    // 422 it throws — happens before any Stripe call could occur. There is
    // none to make here at all; only refund *approval* ever calls Stripe.
    const windowExpired =
      Date.now() - purchase.createdAt.getTime() > REFUND_WINDOW_MS;
    if (windowExpired) {
      throw new RefundWindowExpiredException();
    }

    const refund = await this.refundRepository.create(purchaseId, dto.reason);
    return toRefundResponseDto(refund);
  }
}
