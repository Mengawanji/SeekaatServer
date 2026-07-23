import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * Reused across email-verification and password-reset flows — both are the
 * same semantic failure (a single-use, hash-looked-up, expiring token that
 * is missing, already used, or past `expiresAt`), so one exception with a
 * caller-supplied context reads better than three near-identical classes.
 */
export class InvalidOrExpiredTokenException extends DomainException {
  readonly httpStatus = HttpStatus.BAD_REQUEST;

  constructor(context: 'verification' | 'password reset') {
    super(`This ${context} link is invalid or has expired`);
  }
}
