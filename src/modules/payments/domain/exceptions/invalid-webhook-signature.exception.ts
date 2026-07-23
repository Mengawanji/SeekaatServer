import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown when the `stripe-signature` header fails Stripe SDK verification against the raw request body. */
export class InvalidWebhookSignatureException extends DomainException {
  readonly httpStatus = HttpStatus.BAD_REQUEST;

  constructor() {
    super('Invalid Stripe webhook signature');
  }
}
