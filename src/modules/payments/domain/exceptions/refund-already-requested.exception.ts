import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on the `Refund.purchaseId` unique constraint — at most one refund request per purchase. */
export class RefundAlreadyRequestedException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('A refund has already been requested for this purchase');
  }
}
