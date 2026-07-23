import { customAlphabet } from 'nanoid';

// Unambiguous, URL-safe alphabet (no 0/O/1/I/l) — printed on/shared alongside
// a PDF certificate, so it should be easy to type/read back by hand.
const VERIFICATION_CODE_ALPHABET =
  '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';

const nanoid = customAlphabet(VERIFICATION_CODE_ALPHABET, 12);

/**
 * Generates `Certificate.verificationCode` — a nanoid, not the row's
 * sequential/UUID primary key, specifically so the public
 * `/certificates/verify/:code` endpoint can't be enumerated
 * (database-schema.md §1).
 */
export function generateVerificationCode(): string {
  return nanoid();
}
