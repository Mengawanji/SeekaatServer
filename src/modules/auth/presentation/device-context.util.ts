import { Request } from 'express';
import { DeviceContext } from '../application/services/token.service';

const MAX_DEVICE_LABEL_LENGTH = 255;

/**
 * `RefreshToken.deviceLabel` is documented as a parsed User-Agent (e.g.
 * "Chrome on macOS") — no UA-parsing library is in this project's
 * dependency set yet, so the raw header is stored (truncated) instead.
 * Swap in a real parser here if a friendlier device label is needed later.
 */
export function getDeviceContext(req: Request): DeviceContext {
  const userAgent = req.headers['user-agent'];
  return {
    deviceLabel: userAgent ? userAgent.slice(0, MAX_DEVICE_LABEL_LENGTH) : null,
    ipAddress: req.ip ?? null,
  };
}
