import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../../../../database/redis/redis.constants';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { InvalidOAuthExchangeCodeException } from '../../domain/exceptions/invalid-oauth-exchange-code.exception';
import { InvalidRefreshTokenException } from '../../domain/exceptions/invalid-refresh-token.exception';
import { AuthResponseDto } from '../dto/auth-response.dto';
import { toUserResponseDto } from '../mappers/user.mapper';
import { TokenService, DeviceContext } from './token.service';
import { generateSecureToken } from '../../../../utils/secure-token.util';
import {
  OAUTH_EXCHANGE_CODE_TTL_SECONDS,
  OAUTH_EXCHANGE_REDIS_PREFIX,
} from '../../auth.constants';

/**
 * Bridges the Google OAuth callback (a browser redirect, which can't return
 * a JSON body) to a normal token issuance: the callback stores the linked
 * user's id under a short-lived one-time code in Redis and redirects to
 * `FRONTEND_URL`; the frontend immediately calls this service's `exchange`
 * to get the same `{ accessToken, user }` shape login returns.
 */
@Injectable()
export class OAuthExchangeService {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    private readonly tokenService: TokenService,
  ) {}

  async createExchangeCode(userId: string): Promise<string> {
    const { token: code } = generateSecureToken(24);
    await this.redis.set(
      OAUTH_EXCHANGE_REDIS_PREFIX + code,
      userId,
      'EX',
      OAUTH_EXCHANGE_CODE_TTL_SECONDS,
    );
    return code;
  }

  async exchange(
    code: string,
    device: DeviceContext,
  ): Promise<{ response: AuthResponseDto; refreshToken: string }> {
    const key = OAUTH_EXCHANGE_REDIS_PREFIX + code;
    const userId = await this.redis.getdel(key);
    if (!userId) {
      throw new InvalidOAuthExchangeCodeException();
    }

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new InvalidRefreshTokenException();
    }

    const { accessToken, refreshToken } = await this.tokenService.createSession(
      user,
      device,
    );

    return {
      response: new AuthResponseDto(accessToken, toUserResponseDto(user)),
      refreshToken,
    };
  }
}
