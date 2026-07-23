import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown by `POST /uploads/:assetId/complete` when the asset is no longer `PENDING`. */
export class UploadAlreadyCompletedException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('This upload has already been completed');
  }
}
