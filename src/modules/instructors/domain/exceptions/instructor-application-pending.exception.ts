import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `POST /instructors/apply` when the caller already has a PENDING application awaiting review. */
export class InstructorApplicationPendingException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('You already have an instructor application awaiting review');
  }
}
