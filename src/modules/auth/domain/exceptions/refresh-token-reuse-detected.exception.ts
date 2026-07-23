import { HttpStatus } from '@nestjs/common';
import { DomainException } from '../../../../common/exceptions/domain.exception';

/**
 * Thrown when an already-rotated-out refresh token is replayed — the
 * standard signal of token theft. The caller (RefreshService) must revoke
 * the entire token family before this propagates to the client
 * (architecture.md §5 / module-checklist.md's auth exit criterion).
 */
export class RefreshTokenReuseDetectedException extends DomainException {
  readonly httpStatus = HttpStatus.UNAUTHORIZED;

  constructor() {
    super('Refresh token reuse detected — all sessions have been revoked');
  }
}
