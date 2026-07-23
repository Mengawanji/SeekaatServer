import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `PATCH /courses/:id/archive` when the course isn't `PUBLISHED`. */
export class CourseNotPublishedException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('Only a published course can be archived');
  }
}
