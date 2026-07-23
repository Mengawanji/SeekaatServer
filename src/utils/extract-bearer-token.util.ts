import { Request } from 'express';

/** Pulls the bearer token out of the `Authorization` header, if present. */
export function extractBearerToken(request: Request): string | undefined {
  const [type, token] = request.headers.authorization?.split(' ') ?? [];
  return type === 'Bearer' ? token : undefined;
}
