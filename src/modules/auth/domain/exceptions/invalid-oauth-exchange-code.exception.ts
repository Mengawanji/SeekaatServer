import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** The one-time code from the Google OAuth callback redirect is missing, expired, or already consumed. */
export class InvalidOAuthExchangeCodeException extends DomainException {
  readonly httpStatus = HttpStatus.UNAUTHORIZED;

  constructor() {
    super('This sign-in link is invalid or has expired');
  }
}
