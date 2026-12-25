import { ERROR_CODES } from '@echo-lingo/contracts';
import type { ErrorResponse } from '@echo-lingo/contracts';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';

import { ensureRequestId } from '../correlation/request-id';

import { ApiException } from './api-exception';

interface ErrorParts {
  status: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

const CODE_BY_STATUS: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: ERROR_CODES.VALIDATION_FAILED,
  [HttpStatus.UNAUTHORIZED]: ERROR_CODES.UNAUTHENTICATED,
  [HttpStatus.NOT_FOUND]: ERROR_CODES.NOT_FOUND,
  [HttpStatus.TOO_MANY_REQUESTS]: ERROR_CODES.RATE_LIMITED,
  [HttpStatus.BAD_GATEWAY]: ERROR_CODES.UPSTREAM_UNAVAILABLE,
  [HttpStatus.SERVICE_UNAVAILABLE]: ERROR_CODES.UPSTREAM_UNAVAILABLE,
  [HttpStatus.GATEWAY_TIMEOUT]: ERROR_CODES.UPSTREAM_TIMEOUT,
};

const INTERNAL: ErrorParts = {
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  code: ERROR_CODES.INTERNAL_ERROR,
  message: 'Internal server error',
};

function codeForStatus(status: number): string {
  const known = CODE_BY_STATUS[status];
  if (known) return known;
  // Other 4xx keep their HTTP name (FORBIDDEN, CONFLICT…); other 5xx are internal errors.
  return status < 500
    ? (HttpStatus[status] ?? ERROR_CODES.VALIDATION_FAILED)
    : ERROR_CODES.INTERNAL_ERROR;
}

function messageOf(exception: HttpException): string {
  const response = exception.getResponse();
  const message =
    typeof response === 'string' ? response : (response as { message?: unknown }).message;
  if (Array.isArray(message)) return message.join('; ');
  return typeof message === 'string' && message ? message : exception.message;
}

interface ZodLikeError {
  name: 'ZodError';
  issues: { path: PropertyKey[]; message: string }[];
}

function isZodError(exception: unknown): exception is ZodLikeError {
  const candidate = exception as Partial<ZodLikeError> | undefined;
  return candidate?.name === 'ZodError' && Array.isArray(candidate.issues);
}

/** Maps any thrown value to data-model.md ErrorResponse + HTTP status (never a stack trace). */
export function toErrorParts(exception: unknown): ErrorParts {
  if (exception instanceof ApiException) {
    return {
      status: exception.getStatus(),
      code: exception.code,
      message: messageOf(exception),
      ...(exception.details ? { details: exception.details } : {}),
    };
  }
  if (isZodError(exception)) {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: ERROR_CODES.VALIDATION_FAILED,
      message: 'Validation failed',
      details: {
        issues: exception.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      },
    };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status >= 500 && !CODE_BY_STATUS[status]) return { ...INTERNAL, status };
    return { status, code: codeForStatus(status), message: messageOf(exception) };
  }
  return INTERNAL;
}

interface HttpResponseLike {
  status(code: number): { json(body: unknown): unknown };
  setHeader(name: string, value: string): unknown;
  headersSent?: boolean;
}

/** Global filter: every error leaves the service as the uniform ErrorResponse (FR-009). */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('AllExceptionsFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<object>();
    const res = http.getResponse<HttpResponseLike>();
    const parts = toErrorParts(exception);
    if (parts.code === ERROR_CODES.INTERNAL_ERROR) {
      // Full detail goes to the logs only (with the request id), never to the client.
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : exception,
      );
    }
    if (res.headersSent) return;
    const body: ErrorResponse = {
      code: parts.code,
      message: parts.message,
      requestId: ensureRequestId(req, res),
      ...(parts.details ? { details: parts.details } : {}),
    };
    res.status(parts.status).json(body);
  }
}

interface RawResponse {
  statusCode: number;
  headersSent: boolean;
  setHeader(name: string, value: string): unknown;
  end(body: string): unknown;
}

/**
 * Writes an ErrorResponse from code that runs outside Nest's exception filters (middleware such
 * as the gateway proxy and rate limiter).
 */
export function sendErrorResponse(
  req: object,
  res: RawResponse,
  status: number,
  code: string,
  message: string,
): void {
  if (res.headersSent) return;
  const body: ErrorResponse = { code, message, requestId: ensureRequestId(req, res) };
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}
