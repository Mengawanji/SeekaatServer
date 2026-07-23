import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

export class CategoryNameAlreadyExistsException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('A category with this name already exists');
  }
}
