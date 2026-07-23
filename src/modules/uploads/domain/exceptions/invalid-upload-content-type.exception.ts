import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown by `POST /uploads/presigned-url` when `mimeType` isn't allowed for the declared `type` (api-spec.md: "Server validates size/type before issuing URL"). */
export class InvalidUploadContentTypeException extends DomainException {
  readonly httpStatus = HttpStatus.UNPROCESSABLE_ENTITY;

  constructor(allowedMimeTypes: string[]) {
    super(
      `mimeType is not allowed for this asset type; allowed: ${allowedMimeTypes.join(', ')}`,
    );
  }
}
