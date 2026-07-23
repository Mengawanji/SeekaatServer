import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/** Thrown on `POST /escalations/:id/answer` when the escalation isn't `OPEN` (already answered or expired). */
export class EscalationNotOpenException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super('This escalation is no longer open');
  }
}
