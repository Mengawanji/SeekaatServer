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
function redactSecrets(info: winston.Logform.TransformableInfo) {
  const scrub = (value: unknown): unknown => {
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
  };
  return scrub(info) as winston.Logform.TransformableInfo;
}

export function buildWinstonOptions(
  nodeEnv: string,
): WinstonModuleOptions {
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
