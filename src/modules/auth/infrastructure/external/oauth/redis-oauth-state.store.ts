import { randomBytes } from 'node:crypto';
import type { Request } from 'express';
import Redis from 'ioredis';
import type OAuth2Strategy from 'passport-oauth2';

const STATE_TTL_SECONDS = 300; // 5 minutes — enough to complete Google's consent screen
const STATE_REDIS_PREFIX = 'auth:oauth-state:';

/**
 * CSRF protection for the OAuth redirect flow (coding-standards.md §5:
 * "classic CSRF tokens are only needed on the OAuth callback redirect
 * flow"). `passport-oauth2`'s built-in state store requires
 * `express-session`, which this stateless-JWT app doesn't run — this
 * reimplements the same store/verify contract against Redis instead.
 * Constructed directly by `GoogleStrategy` (not a Nest provider) since it
 * needs the raw `Redis` client before `super()` can run.
 */
export class RedisOAuthStateStore implements OAuth2Strategy.StateStore {
  constructor(private readonly redis: Redis) {}

  store(req: Request, callback: OAuth2Strategy.StateStoreStoreCallback): void;
  store(
    req: Request,
    meta: OAuth2Strategy.Metadata,
    callback: OAuth2Strategy.StateStoreStoreCallback,
  ): void;
  store(
    _req: Request,
    metaOrCallback:
      OAuth2Strategy.Metadata | OAuth2Strategy.StateStoreStoreCallback,
    callback?: OAuth2Strategy.StateStoreStoreCallback,
  ): void {
    const cb =
      typeof metaOrCallback === 'function' ? metaOrCallback : callback!;
    const state = randomBytes(24).toString('hex');
    this.redis
      .set(STATE_REDIS_PREFIX + state, '1', 'EX', STATE_TTL_SECONDS)
      .then(() => cb(null, state))
      .catch((err: Error) => cb(err, undefined));
  }

  verify(
    req: Request,
    state: string,
    callback: OAuth2Strategy.StateStoreVerifyCallback,
  ): void;
  verify(
    req: Request,
    state: string,
    meta: OAuth2Strategy.Metadata,
    callback: OAuth2Strategy.StateStoreVerifyCallback,
  ): void;
  verify(
    _req: Request,
    providedState: string,
    metaOrCallback:
      OAuth2Strategy.Metadata | OAuth2Strategy.StateStoreVerifyCallback,
    callback?: OAuth2Strategy.StateStoreVerifyCallback,
  ): void {
    const cb =
      typeof metaOrCallback === 'function' ? metaOrCallback : callback!;
    this.redis
      .getdel(STATE_REDIS_PREFIX + providedState)
      .then((value) => {
        if (!value) {
          cb(null, false, {
            message: 'Invalid or expired OAuth authorization state',
          });
          return;
        }
        cb(null, true, undefined);
      })
      .catch((err: Error) => cb(err, false, undefined));
  }
}
