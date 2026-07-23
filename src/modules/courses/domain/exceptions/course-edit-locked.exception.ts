import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `PATCH /courses/:id` while the course is `IN_REVIEW` (api-spec.md). */
export class CourseEditLockedException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('This course cannot be edited while it is awaiting review');
  }
}
