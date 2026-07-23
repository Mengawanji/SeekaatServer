import { randomBytes, createHash } from 'node:crypto';

/**
 * Generates an opaque bearer token plus its SHA-256 hash. Only the hash is
 * ever persisted (e.g. `RefreshToken.tokenHash`, `EmailVerificationToken.tokenHash`,
 * `PasswordResetToken.tokenHash`) — the raw token is handed to the client once
 * and is unrecoverable from the stored hash, same rationale as a password hash.
 */
export function generateSecureToken(byteLength = 32): {
  token: string;
  tokenHash: string;
} {
  const token = randomBytes(byteLength).toString('hex');
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
