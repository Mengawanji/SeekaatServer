import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on approve/reject when the target refund isn't `REQUESTED` (already decided). */
export class RefundNotPendingException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('This refund request has already been reviewed');
  }
}
