import { MessageSendRateLimiter } from '../infrastructure/rate-limit/message-send-rate-limiter.service';
import { AppConfigService } from '../../../config/app-config.service';

describe('MessageSendRateLimiter', () => {
  let limiter: MessageSendRateLimiter;
  let redis: { incr: jest.Mock; pexpire: jest.Mock };
  let appConfig: jest.Mocked<AppConfigService>;

  beforeEach(() => {
    redis = { incr: jest.fn(), pexpire: jest.fn() };
    appConfig = {
      nodeEnv: 'production',
    } as unknown as jest.Mocked<AppConfigService>;

    limiter = new MessageSendRateLimiter(redis as never, appConfig);
  });

  it('sets an expiry only on the first increment of a window', async () => {
    redis.incr.mockResolvedValue(1);

    await limiter.isAllowed('student-1');

    expect(redis.pexpire).toHaveBeenCalledWith(
      'chat:message-send-throttle:student-1',
      60_000,
    );
  });

  it('does not re-set the expiry on subsequent increments', async () => {
    redis.incr.mockResolvedValue(2);

    await limiter.isAllowed('student-1');

    expect(redis.pexpire).not.toHaveBeenCalled();
  });

  it('allows requests at or under the production strict-tier limit (10/60s)', async () => {
    redis.incr.mockResolvedValue(10);

    await expect(limiter.isAllowed('student-1')).resolves.toBe(true);
  });

  it('blocks requests over the production strict-tier limit', async () => {
    redis.incr.mockResolvedValue(11);

    await expect(limiter.isAllowed('student-1')).resolves.toBe(false);
  });

  it('relaxes the limit in test mode so e2e suites are not throttled', async () => {
    appConfig = { nodeEnv: 'test' } as unknown as jest.Mocked<AppConfigService>;
    limiter = new MessageSendRateLimiter(redis as never, appConfig);
    redis.incr.mockResolvedValue(5000);

    await expect(limiter.isAllowed('student-1')).resolves.toBe(true);
  });
});
