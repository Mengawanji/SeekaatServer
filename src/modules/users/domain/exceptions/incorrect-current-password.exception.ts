import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Also thrown for OAuth-only accounts (no `passwordHash` yet) — there is no current password to match. */
export class IncorrectCurrentPasswordException extends DomainException {
  readonly httpStatus = HttpStatus.UNAUTHORIZED;

  constructor() {
    super('Current password is incorrect');
  }
}
