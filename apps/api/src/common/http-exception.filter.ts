import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { reportError } from './monitoring';

/** Unified error body for every API error (docs/architecture.md §5). */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500) reportError(exception);
      const body = exception.getResponse();
      const payload =
        typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
      const code =
        typeof payload.code === 'string'
          ? payload.code
          : (STATUS_CODES[status] ?? `HTTP_${status}`);
      const rawMessage = payload.message ?? exception.message;
      // class-validator returns an array of messages; expose it as details.
      const message = Array.isArray(rawMessage) ? 'Validation failed' : String(rawMessage);
      const details = Array.isArray(rawMessage) ? rawMessage : payload.details;
      res
        .status(status)
        .json({ error: { code, message, ...(details ? { details } : {}) } } satisfies ApiErrorBody);
      return;
    }

    // Unknown errors never leak internals to the client.
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    reportError(exception);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    } satisfies ApiErrorBody);
  }
}
