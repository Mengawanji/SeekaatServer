import { RedisOAuthStateStore } from '../infrastructure/external/oauth/redis-oauth-state.store';

describe('RedisOAuthStateStore', () => {
  let redis: { set: jest.Mock; getdel: jest.Mock };
  let store: RedisOAuthStateStore;

  beforeEach(() => {
    redis = { set: jest.fn().mockResolvedValue('OK'), getdel: jest.fn() };
    store = new RedisOAuthStateStore(redis as never);
  });

  it('stores a fresh random state with a TTL and returns it via callback', () => {
    return new Promise<void>((resolve) => {
      store.store({} as never, (err, state) => {
        expect(err).toBeNull();
        expect(typeof state).toBe('string');
        expect(redis.set).toHaveBeenCalledWith(
          expect.stringContaining('auth:oauth-state:'),
          '1',
          'EX',
          300,
        );
        resolve();
      });
    });
  });

  it('verify fails when the state is unknown/expired (one-time-use already consumed)', () => {
    redis.getdel.mockResolvedValue(null);
    return new Promise<void>((resolve) => {
      store.verify({} as never, 'bad-state', (err, ok, info: unknown) => {
        expect(err).toBeNull();
        expect(ok).toBe(false);
        expect((info as { message?: string } | undefined)?.message).toContain(
          'Invalid or expired',
        );
        resolve();
      });
    });
  });

  it('verify succeeds and consumes the state atomically', () => {
    redis.getdel.mockResolvedValue('1');
    return new Promise<void>((resolve) => {
      store.verify({} as never, 'good-state', (err, ok) => {
        expect(err).toBeNull();
        expect(ok).toBe(true);
        expect(redis.getdel).toHaveBeenCalledWith(
          'auth:oauth-state:good-state',
        );
        resolve();
      });
    });
  });
});
