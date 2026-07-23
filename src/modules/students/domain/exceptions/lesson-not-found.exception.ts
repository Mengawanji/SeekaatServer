import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown when a progress/bookmark/note write targets a lesson that doesn't exist, or exists but isn't part of the enrollment's course. */
export class LessonNotFoundException extends DomainException {
  readonly httpStatus = HttpStatus.NOT_FOUND;

  constructor() {
    super('Lesson not found in this course');
  }
}
