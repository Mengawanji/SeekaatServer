import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { Role } from '@prisma/client';
import { AppConfigService } from '../../../../config/app-config.service';
import { JwtPayload } from '../../../../common/types/jwt-payload.type';
import {
  generateSecureToken,
  hashToken,
} from '../../../../utils/secure-token.util';
import { parseDurationMs } from '../../../../utils/duration.util';
import {
  type IRefreshTokenRepository,
  REFRESH_TOKEN_REPOSITORY,
} from '../../domain/repositories/refresh-token.repository.interface';
import { InvalidRefreshTokenException } from '../../domain/exceptions/invalid-refresh-token.exception';
import { RefreshTokenReuseDetectedException } from '../../domain/exceptions/refresh-token-reuse-detected.exception';

export interface DeviceContext {
  deviceLabel: string | null;
  ipAddress: string | null;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

interface AccessTokenSubject {
  id: string;
  email: string;
  role: Role;
}

/**
 * Owns the refresh-token lifecycle: issuance, rotation, and replay (theft)
 * detection. `familyId` groups a device's rotation chain; replaying an
 * already-rotated-out token revokes the whole family
 * (architecture.md §5 / database-schema.md §1).
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly appConfig: AppConfigService,
    @Inject(REFRESH_TOKEN_REPOSITORY)
    private readonly refreshTokenRepository: IRefreshTokenRepository,
  ) {}

  generateAccessToken(user: AccessTokenSubject): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    return this.jwtService.sign(payload);
  }

  /** New login/OAuth session: starts a brand-new rotation family. */
  async createSession(
    user: AccessTokenSubject,
    device: DeviceContext,
  ): Promise<SessionTokens> {
    const familyId = randomUUID();
    const { token, tokenHash } = generateSecureToken();
    await this.refreshTokenRepository.create({
      userId: user.id,
      tokenHash,
      familyId,
      deviceLabel: device.deviceLabel,
      ipAddress: device.ipAddress,
      expiresAt: this.refreshExpiryDate(),
    });
    return { accessToken: this.generateAccessToken(user), refreshToken: token };
  }

  /**
   * Rotates a refresh token within its existing family. Throws
   * `RefreshTokenReuseDetectedException` (after revoking the whole family)
   * if the presented token was already rotated out — the standard replay
   * signal — or `InvalidRefreshTokenException` for any other invalid case.
   * Returns the rotated-in refresh token and the owning user id; the caller
   * fetches the user and mints the new access token.
   */
  async rotateSession(
    rawRefreshToken: string,
    device: DeviceContext,
  ): Promise<{ refreshToken: string; userId: string }> {
    const existing = await this.refreshTokenRepository.findByTokenHash(
      hashToken(rawRefreshToken),
    );
    if (!existing) {
      throw new InvalidRefreshTokenException();
    }
    if (existing.isRevoked) {
      await this.refreshTokenRepository.revokeFamily(existing.familyId);
      throw new RefreshTokenReuseDetectedException();
    }
    if (existing.expiresAt.getTime() < Date.now()) {
      throw new InvalidRefreshTokenException();
    }

    const { token, tokenHash } = generateSecureToken();
    await this.refreshTokenRepository.revokeAndReplace(existing.id, {
      userId: existing.userId,
      tokenHash,
      familyId: existing.familyId,
      deviceLabel: device.deviceLabel,
      ipAddress: device.ipAddress,
      expiresAt: this.refreshExpiryDate(),
    });

    return { refreshToken: token, userId: existing.userId };
  }

  /** logout: revokes only the family the presented refresh token belongs to. */
  async revokeSessionByToken(
    rawRefreshToken: string,
    expectedUserId: string,
  ): Promise<void> {
    const existing = await this.refreshTokenRepository.findByTokenHash(
      hashToken(rawRefreshToken),
    );
    if (!existing || existing.userId !== expectedUserId) {
      return; // idempotent: nothing to revoke, or not this caller's token
    }
    await this.refreshTokenRepository.revokeFamily(existing.familyId);
  }

  /** logout-all: revokes every family for the user, regardless of device. */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.refreshTokenRepository.revokeAllForUser(userId);
  }

  private refreshExpiryDate(): Date {
    return new Date(
      Date.now() + parseDurationMs(this.appConfig.jwt.refreshExpiresIn),
    );
  }
}
