import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * Deviation from api-spec.md, documented there in the same change: the
 * Google OAuth callback redirects the browser to `FRONTEND_URL` with a
 * short-lived one-time code rather than returning tokens directly (the
 * callback is a browser redirect, not a fetch call, so it can't hand back
 * a JSON body). The frontend calls this endpoint to exchange that code for
 * the same `{ accessToken, user }` shape login returns, plus the refresh
 * cookie.
 */
export class OAuthExchangeDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code: string;
}
