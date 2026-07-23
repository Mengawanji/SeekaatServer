import { WinstonModuleOptions, utilities } from 'nest-winston';
import * as winston from 'winston';
import { getCorrelationId } from '../interceptors/correlation-id.context';

/** Stamps the current request's correlation ID (from AsyncLocalStorage) onto every log line. */
function withCorrelationId(info: winston.Logform.TransformableInfo) {
  const correlationId = getCorrelationId();
  return correlationId ? { ...info, correlationId } : info;
}

const REDACTED = '[REDACTED]';
const SECRET_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'authorization',
  'apikey',
]);

/** Recursively redacts known secret-shaped fields before they hit the log transport. */
function scrub(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(scrub);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SECRET_KEYS.has(k.toLowerCase()) ? REDACTED : scrub(v),
      ]),
    );
  }
  return value;
}

/**
 * Rebuilding `info` itself via `Object.entries`/`fromEntries` (as `scrub`
 * does for nested values) would silently drop winston's Symbol-keyed
 * properties (`Symbol.for('message')`, `Symbol.for('level')`) that every
 * downstream format step relies on, breaking log output entirely. Mutate
 * `info`'s own string-keyed properties in place instead, leaving its
 * symbols untouched.
 */
function redactSecrets(info: winston.Logform.TransformableInfo) {
  for (const key of Object.keys(info)) {
    (info as Record<string, unknown>)[key] = SECRET_KEYS.has(key.toLowerCase())
      ? REDACTED
      : scrub((info as Record<string, unknown>)[key]);
  }
  return info;
}

export function buildWinstonOptions(nodeEnv: string): WinstonModuleOptions {
  const isProduction = nodeEnv === 'production';

  return {
    level: isProduction ? 'info' : 'debug',
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format(withCorrelationId)(),
      winston.format(redactSecrets)(),
      isProduction
        ? winston.format.json()
        : winston.format.combine(
            winston.format.ms(),
            utilities.format.nestLike('Seekaat', {
              colors: true,
              prettyPrint: true,
            }),
          ),
    ),
    transports: [new winston.transports.Console()],
  };
}
