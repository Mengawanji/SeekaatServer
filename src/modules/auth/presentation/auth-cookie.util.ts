import { Response } from 'express';
import { AppConfigService } from '../../../config/app-config.service';
import { parseDurationMs } from '../../../utils/duration.util';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from '../auth.constants';

/** httpOnly + SameSite=Strict refresh cookie (architecture.md §5) — never in the response body. */
export function setRefreshCookie(
  res: Response,
  refreshToken: string,
  appConfig: AppConfigService,
): void {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: appConfig.isProduction,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    maxAge: parseDurationMs(appConfig.jwt.refreshExpiresIn),
  });
}

export function clearRefreshCookie(
  res: Response,
  appConfig: AppConfigService,
): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: appConfig.isProduction,
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
  });
}
