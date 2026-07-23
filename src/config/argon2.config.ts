import { type HashOptions, argon2id } from 'argon2';

/**
 * OWASP-recommended Argon2id tuning (memory cost in KiB, time cost in
 * iterations) — coding-standards.md §5 requires these documented here rather
 * than inlined at the call site. `raw` is deliberately omitted (defaults to
 * false) so `argon2.hash()` resolves to its string-returning overload.
 */
export const ARGON2_OPTIONS: HashOptions = {
  type: argon2id,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};
