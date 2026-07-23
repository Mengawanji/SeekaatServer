import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `POST /courses/:id/reviews` when the caller has no completed Purchase/Enrollment for the course. */
export class ReviewNotEligibleException extends DomainException {
  readonly httpStatus = HttpStatus.FORBIDDEN;

  constructor() {
    super('You must purchase or be enrolled in this course to review it');
  }
}
