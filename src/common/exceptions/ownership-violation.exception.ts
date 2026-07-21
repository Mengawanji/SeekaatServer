import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain.exception';

/**
 * Thrown by application services (never guards) when a 🔒🎓 caller is
 * authenticated and holds the right role, but does not own the specific
 * resource being acted on — e.g. an instructor editing another instructor's
 * course. See api-spec.md's auth legend and coding-standards.md §5.
 */
export class OwnershipViolationException extends DomainException {
  readonly httpStatus = HttpStatus.FORBIDDEN;

  constructor(message = 'You do not have permission to access this resource') {
    super(message);
  }
}
