import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * Thrown by `lessons` (not `courses`' own identically-named exception) when
 * `POST /courses/:courseId/sections` targets a non-existent course — kept
 * local to this module the same way `auth` and `users` each keep their own
 * `User`-table repository (see `users/domain/repositories/user.repository.interface.ts`).
 */
export class CourseNotFoundException extends DomainException {
  readonly httpStatus = HttpStatus.NOT_FOUND;

  constructor() {
    super('Course not found');
  }
}
