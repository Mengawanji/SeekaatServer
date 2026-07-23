import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

export class EmailAlreadyInUseException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('An account with this email already exists');
  }
}
