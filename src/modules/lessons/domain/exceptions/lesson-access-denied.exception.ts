import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * Thrown by `GET /lessons/:id` when the lesson is not `isPreview` and the
 * caller is neither enrolled in the course, its owning instructor, nor an
 * admin (api-spec.md: "🔒 (enrolled) or 🌐 if isPreview=true").
 */
export class LessonAccessDeniedException extends DomainException {
  readonly httpStatus = HttpStatus.FORBIDDEN;

  constructor() {
    super('You must be enrolled in this course to view this lesson');
  }
}
