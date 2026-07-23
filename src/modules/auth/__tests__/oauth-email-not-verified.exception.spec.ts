import { HttpStatus } from '@nestjs/common';
import { OAuthEmailNotVerifiedException } from '../domain/exceptions/oauth-email-not-verified.exception';

describe('OAuthEmailNotVerifiedException', () => {
  it('maps to 409 Conflict with a message explaining the auto-link refusal', () => {
    const error = new OAuthEmailNotVerifiedException();
    expect(error.httpStatus).toBe(HttpStatus.CONFLICT);
    expect(error.message).toContain('already exists');
  });
});
