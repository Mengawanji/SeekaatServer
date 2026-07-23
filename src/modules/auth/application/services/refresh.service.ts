import { Inject, Injectable } from '@nestjs/common';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { InvalidRefreshTokenException } from '../../domain/exceptions/invalid-refresh-token.exception';
import { AccountSuspendedException } from '../../domain/exceptions/account-suspended.exception';
import { AccessTokenResponseDto } from '../dto/auth-response.dto';
import { TokenService, DeviceContext } from './token.service';

@Injectable()
export class RefreshService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    private readonly tokenService: TokenService,
  ) {}

  async refresh(
    rawRefreshToken: string,
    device: DeviceContext,
  ): Promise<{ response: AccessTokenResponseDto; refreshToken: string }> {
    // Replay detection (RefreshTokenReuseDetectedException) and plain
    // invalid/expired cases (InvalidRefreshTokenException) both propagate
    // from here — the controller clears the cookie on either.
    const { refreshToken, userId } = await this.tokenService.rotateSession(
      rawRefreshToken,
      device,
    );

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new InvalidRefreshTokenException();
    }
    if (user.isSuspended) {
      throw new AccountSuspendedException();
    }

    const accessToken = this.tokenService.generateAccessToken(user);
    return { response: new AccessTokenResponseDto(accessToken), refreshToken };
  }
}
