import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown when a student without a completed Purchase/Enrollment tries to open a course's chat (dependency-graph.md: "verify enrollment before allowing chat access"). */
export class NotEnrolledException extends DomainException {
  readonly httpStatus = HttpStatus.FORBIDDEN;

  constructor() {
    super('You must be enrolled in this course to use its chat');
  }
}
