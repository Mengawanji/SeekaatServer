import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown by `POST /uploads/presigned-url` when `sizeBytes` exceeds the limit for the declared `type`. */
export class UploadTooLargeException extends DomainException {
  readonly httpStatus = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(maxSizeBytes: number) {
    super(
      `sizeBytes exceeds the ${maxSizeBytes}-byte limit for this asset type`,
    );
  }
}
