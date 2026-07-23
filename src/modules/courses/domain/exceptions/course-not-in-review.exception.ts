import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on approve/reject when the target course isn't `IN_REVIEW`. */
export class CourseNotInReviewException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('This course is not awaiting review');
  }
}
