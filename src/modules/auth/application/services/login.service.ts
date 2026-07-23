import { Inject, Injectable } from '@nestjs/common';
import { verifyPassword } from '../../../../utils/argon2.util';
import {
  type IUserRepository,
  USER_REPOSITORY,
} from '../../domain/repositories/user.repository.interface';
import { InvalidCredentialsException } from '../../domain/exceptions/invalid-credentials.exception';
import { AccountSuspendedException } from '../../domain/exceptions/account-suspended.exception';
import { LoginDto } from '../dto/login.dto';
import { AuthResponseDto } from '../dto/auth-response.dto';
import { toUserResponseDto } from '../mappers/user.mapper';
import { TokenService, DeviceContext } from './token.service';

@Injectable()
export class LoginService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository,
    private readonly tokenService: TokenService,
  ) {}

  async login(
    dto: LoginDto,
    device: DeviceContext,
  ): Promise<{ response: AuthResponseDto; refreshToken: string }> {
    const user = await this.userRepository.findByEmail(dto.email);
    // OAuth-only accounts have `passwordHash: null` — treated identically to
    // "not found" so the error message never distinguishes the two.
    if (!user || !user.passwordHash) {
      throw new InvalidCredentialsException();
    }

    const passwordMatches = await verifyPassword(
      user.passwordHash,
      dto.password,
    );
    if (!passwordMatches) {
      throw new InvalidCredentialsException();
    }

    if (user.isSuspended) {
      throw new AccountSuspendedException();
    }

    await this.userRepository.updateLastLoginAt(user.id);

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
