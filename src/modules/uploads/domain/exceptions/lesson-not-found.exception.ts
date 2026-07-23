import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * Thrown by `uploads` (not `lessons`' identically-named exception) when
 * `POST /uploads/presigned-url` targets a non-existent lesson — kept local
 * the same way `auth`/`users` each keep their own `User`-table repository.
 */
export class LessonNotFoundException extends DomainException {
  readonly httpStatus = HttpStatus.NOT_FOUND;

  constructor() {
    super('Lesson not found');
  }
}
