import { Injectable } from '@nestjs/common';
import { MessageResponseDto } from '../dto/auth-response.dto';
import { TokenService } from './token.service';

@Injectable()
export class LogoutService {
  constructor(private readonly tokenService: TokenService) {}

  /** Revokes only the current device's token family. Idempotent if the cookie is absent/stale. */
  async logout(
    rawRefreshToken: string | undefined,
    userId: string,
  ): Promise<MessageResponseDto> {
    if (rawRefreshToken) {
      await this.tokenService.revokeSessionByToken(rawRefreshToken, userId);
    }
    return new MessageResponseDto('Logged out successfully.');
  }

  /** Revokes every token family for the user, across all devices. */
  async logoutAll(userId: string): Promise<MessageResponseDto> {
    await this.tokenService.revokeAllSessions(userId);
    return new MessageResponseDto('Logged out of all devices.');
  }
}
