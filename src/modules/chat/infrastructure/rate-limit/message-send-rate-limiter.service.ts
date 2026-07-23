import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../../database/redis/redis.constants';
import { AppConfigService } from '../../../../config/app-config.service';
import { IMessageSendRateLimiter } from './message-send-rate-limiter.interface';

const WINDOW_MS = 60_000;
/** Matches `auth.constants.ts`'s `AUTH_THROTTLE.strict` — same strict tier, same numbers. */
const PRODUCTION_LIMIT = 10;
const TEST_LIMIT = 10_000;
const REDIS_KEY_PREFIX = 'chat:message-send-throttle:';

@Injectable()
export class MessageSendRateLimiter implements IMessageSendRateLimiter {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly appConfig: AppConfigService,
  ) {}

  async isAllowed(userId: string): Promise<boolean> {
    const limit =
      this.appConfig.nodeEnv === 'test' ? TEST_LIMIT : PRODUCTION_LIMIT;
    const key = `${REDIS_KEY_PREFIX}${userId}`;

    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.pexpire(key, WINDOW_MS);
    }
    return count <= limit;
  }
}
