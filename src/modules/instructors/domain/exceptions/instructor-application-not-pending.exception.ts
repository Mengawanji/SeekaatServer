import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on approve/reject when the target application has already been reviewed. */
export class InstructorApplicationNotPendingException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('This instructor application has already been reviewed');
  }
}
