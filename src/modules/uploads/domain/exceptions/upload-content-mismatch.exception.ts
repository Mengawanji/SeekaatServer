import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown by `POST /uploads/:assetId/complete` when the uploaded bytes' magic number doesn't match the asset's declared `type` (coding-standards.md §5). */
export class UploadContentMismatchException extends DomainException {
  readonly httpStatus = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor() {
    super('Uploaded content does not match the declared asset type');
  }
}
