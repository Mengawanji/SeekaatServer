import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

export class ReviewAlreadyExistsException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('You have already reviewed this course');
  }
}
