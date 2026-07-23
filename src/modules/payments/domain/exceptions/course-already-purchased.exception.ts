import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

export class CourseAlreadyPurchasedException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('You already own this course');
  }
}
