import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `POST /courses/:id/submit-for-review` when the course isn't DRAFT. */
export class CourseNotDraftException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('Only a draft course can be submitted for review');
  }
}
