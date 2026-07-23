import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown when a refund is requested for a Purchase that never completed (still PENDING/FAILED). */
export class PurchaseNotRefundableException extends DomainException {
  readonly httpStatus = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor() {
    super('This purchase has not completed and cannot be refunded');
  }
}
