import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `POST /instructors/apply` when the caller is already an APPROVED instructor. */
export class AlreadyApprovedInstructorException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('You are already an approved instructor');
  }
}
