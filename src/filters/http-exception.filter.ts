import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import type { LoggerService } from '@nestjs/common';
import { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { DomainException } from '../common/exceptions/domain.exception';
import { getCorrelationId } from '../interceptors/correlation-id.context';

const GENERIC_SERVER_ERROR_MESSAGE = 'Internal server error';

/** Human-readable reason phrase matching api-spec.md's error envelope example (e.g. "Bad Request", not "BAD_REQUEST"). */
function reasonPhrase(status: HttpStatus): string {
  return STATUS_CODES[status] ?? 'Error';
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: LoggerService,
    // Passed in explicitly from main.ts (via AppConfigService.isProduction)
    // rather than read from process.env directly — coding-standards.md §7.
    // Not injected via DI because this filter is constructed manually with
    // `new HttpExceptionFilter(...)` in main.ts, before the request pipeline
    // (and thus before any AppConfigService-based guard/interceptor) exists.
    private readonly isProduction: boolean,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      // `@Catch()` with no args + `useGlobalFilters()` also reaches non-HTTP
      // entry points — notably `@golevelup/nestjs-rabbitmq`'s
      // `@RabbitSubscribe` message handlers (e.g. `students`'
      // `PurchaseCompletedConsumer`, run in-process per coding-standards.md
      // §10) — which have no HTTP response to write. There's nothing to send
      // a status/JSON envelope to; log it and let the RabbitMQ client
      // library's own nack/retry handling (already logging "Error processing
      // message on handler [...]") take over.
      this.logger.error(
        `Unhandled exception in non-HTTP context: ${exception instanceof Error ? exception.stack : String(exception)}`,
        undefined,
        'ExceptionFilter',
      );
      return;
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { statusCode, error, message } = this.resolve(
      exception,
      this.isProduction,
    );

    const envelope = {
      statusCode,
      error,
      message,
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
      correlationId: getCorrelationId() ?? 'unknown',
    };

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `Unhandled exception: ${exception instanceof Error ? exception.stack : String(exception)}`,
        undefined,
        'ExceptionFilter',
      );
    } else {
      this.logger.warn(
        `${statusCode} ${error}: ${JSON.stringify(message)}`,
        'ExceptionFilter',
      );
    }

    response.status(statusCode).json(envelope);
  }

  private resolve(
    exception: unknown,
    isProduction: boolean,
  ): { statusCode: HttpStatus; error: string; message: string | string[] } {
    if (exception instanceof DomainException) {
      return {
        statusCode: exception.httpStatus,
        error: reasonPhrase(exception.httpStatus),
        message: exception.message,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ??
            exception.message);
      return {
        statusCode: status,
        error: reasonPhrase(status),
        message,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: reasonPhrase(HttpStatus.INTERNAL_SERVER_ERROR),
      message: isProduction
        ? GENERIC_SERVER_ERROR_MESSAGE
        : exception instanceof Error
          ? exception.message
          : 'Unknown error',
    };
  }
}
