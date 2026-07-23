import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

export class AccountSuspendedException extends DomainException {
  readonly httpStatus = HttpStatus.FORBIDDEN;

  constructor() {
    super('This account has been suspended');
  }
}
