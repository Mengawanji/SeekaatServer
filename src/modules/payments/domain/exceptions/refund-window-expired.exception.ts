import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * Thrown on `POST /payments/:purchaseId/refund-request` when more than 7
 * days have passed since `Purchase.createdAt` (api-spec.md). Named to match
 * coding-standards.md §4's example. implementation-plan.md's Phase 8 exit
 * criterion requires this returns 422 *before* any Stripe call is made — the
 * window check runs purely against `Purchase.createdAt`, so that's inherent:
 * refund *requests* never touch Stripe at all, only refund *approval* does.
 */
export class RefundWindowExpiredException extends DomainException {
  readonly httpStatus = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor() {
    super('The 7-day refund window for this purchase has expired');
  }
}
