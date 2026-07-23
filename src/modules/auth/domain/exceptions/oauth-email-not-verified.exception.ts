import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * An account already exists for this email, but Google reports the email as
 * unverified on its side. Auto-linking (architecture.md §5) requires a
 * *verified* email match — linking here would let an attacker take over an
 * existing account by registering an unverified Google address that matches
 * a victim's email.
 */
export class OAuthEmailNotVerifiedException extends DomainException {
  readonly httpStatus = HttpStatus.CONFLICT;

  constructor() {
    super(
      'An account with this email already exists. Please sign in with your password, or verify this email with Google first.',
    );
  }
}
