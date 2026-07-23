import * as argon2 from 'argon2';
import { ARGON2_OPTIONS } from '../config/argon2.config';

/** Argon2id hash — never bcrypt/MD5/SHA (coding-standards.md §5). */
export function hashPassword(plainText: string): Promise<string> {
  return argon2.hash(plainText, ARGON2_OPTIONS);
}

export function verifyPassword(
  hash: string,
  plainText: string,
): Promise<boolean> {
  return argon2.verify(hash, plainText);
}
