const UNIT_TO_MS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/** Parses env-style durations (`15m`, `30d`, `24h`) into milliseconds. */
export function parseDurationMs(input: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(input.trim());
  if (!match) {
    throw new Error(`Invalid duration format: "${input}"`);
  }
  const [, value, unit] = match;
  return Number(value) * UNIT_TO_MS[unit];
}
