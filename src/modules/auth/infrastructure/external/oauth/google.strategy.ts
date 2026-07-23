import { Inject, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, Profile, VerifyCallback } from 'passport-google-oauth20';
import Redis from 'ioredis';
import { AppConfigService } from '../../../../../config/app-config.service';
import { REDIS_CLIENT } from '../../../../../database/redis/redis.constants';
import { GoogleProfile } from './google-profile.type';
import { RedisOAuthStateStore } from './redis-oauth-state.store';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(appConfig: AppConfigService, @Inject(REDIS_CLIENT) redis: Redis) {
    const google = appConfig.google;
    super({
      clientID: google.clientId,
      clientSecret: google.clientSecret,
      callbackURL: google.callbackUrl,
      scope: ['email', 'profile'],
      // CSRF protection on the redirect flow (coding-standards.md §5) via a
      // Redis-backed state store — see RedisOAuthStateStore.
      store: new RedisOAuthStateStore(redis),
    });
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): void {
    const email = profile.emails?.[0]?.value;
    if (!email) {
      done(new Error('Google profile did not include an email address'));
      return;
    }

    const normalized: GoogleProfile = {
      providerAccountId: profile.id,
      email,
      emailVerified: profile.emails?.[0]?.verified === true,
      firstName: profile.name?.givenName ?? profile.displayName ?? 'Google',
      lastName: profile.name?.familyName ?? 'User',
      avatarUrl: profile.photos?.[0]?.value ?? null,
    };

    done(null, normalized as unknown as Express.User);
  }
}
