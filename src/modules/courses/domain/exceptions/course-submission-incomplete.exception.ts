import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on submit-for-review when the course has no section with at least one lesson. */
export class CourseSubmissionIncompleteException extends DomainException {
  readonly httpStatus = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor() {
    super(
      'This course needs at least one section with at least one lesson before it can be submitted for review',
    );
  }
}
