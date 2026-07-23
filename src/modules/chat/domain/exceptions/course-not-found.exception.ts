import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on conversation get-or-create when the course doesn't exist or isn't PUBLISHED. */
export class CourseNotFoundException extends DomainException {
  readonly httpStatus = HttpStatus.NOT_FOUND;

  constructor() {
    super('Course not found');
  }
}
