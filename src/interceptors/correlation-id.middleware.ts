import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { correlationIdStorage } from './correlation-id.context';

const HEADER = 'x-correlation-id';

/**
 * Applied as raw Express middleware (not an interceptor) so it runs before
 * guards — every request/response gets a correlation ID, including ones
 * rejected by a guard before any interceptor would run.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const correlationId =
      (req.headers[HEADER] as string | undefined) || randomUUID();
    req.headers[HEADER] = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);
    correlationIdStorage.run(correlationId, next);
  }
}
