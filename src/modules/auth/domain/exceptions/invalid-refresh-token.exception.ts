import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Missing, malformed, unknown, expired, or already-consumed-non-replay refresh token. */
export class InvalidRefreshTokenException extends DomainException {
  readonly httpStatus = HttpStatus.UNAUTHORIZED;

  constructor() {
    super('Refresh token is missing, invalid, or expired');
  }
}
