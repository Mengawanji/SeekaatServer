import { deterministicNotificationId } from '../application/notification-id.util';

describe('deterministicNotificationId', () => {
  it('returns the same id for the same parts', () => {
    const a = deterministicNotificationId([
      'ESCALATION_CREATED',
      'escalation-1',
    ]);
    const b = deterministicNotificationId([
      'ESCALATION_CREATED',
      'escalation-1',
    ]);
    expect(a).toBe(b);
  });

  it('returns a different id for different parts', () => {
    const a = deterministicNotificationId([
      'ESCALATION_CREATED',
      'escalation-1',
    ]);
    const b = deterministicNotificationId([
      'ESCALATION_CREATED',
      'escalation-2',
    ]);
    expect(a).not.toBe(b);
  });

  it('returns a well-formed UUID', () => {
    const id = deterministicNotificationId([
      'CERTIFICATE_ISSUED',
      'certificate-1',
    ]);
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});
