import type { IncomingMessage, ServerResponse } from 'node:http';

import type { ComponentName } from '@echo-lingo/contracts';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import pino from 'pino';
import type { DestinationStream, Level } from 'pino';

import { ensureRequestId, hasClientRequestId } from '../correlation/request-id';

export interface LoggingOptions {
  /** Default: `LOG_LEVEL` (info). */
  level?: Level;
  /** Default: stdout. Tests pass a stream to inspect the lines. */
  destination?: DestinationStream;
}

/** Headers that must never reach the logs (constitution Principle VIII). */
export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  // Who asked is never in a log line; the request id is what links a line to a request (FR-029 of 006).
  'req.headers["x-user-id"]',
  'res.headers["set-cookie"]',
];

/**
 * Query parameters that carry one-time secrets (the OAuth `code` and `state` of the Google
 * callback, any token): their values never reach the logs, in `url` nor in `query`.
 */
export const REDACTED_QUERY_PARAMS = [
  'code',
  'state',
  'token',
  'access_token',
  'id_token',
  // Search text, such as the topic of a video search (feature 006, FR-029).
  'q',
  // The saved address of a photo that media-svc fetches for the model (feature 007, FR-035).
  'url',
];

interface SerializedRequest {
  url?: string;
  query?: Record<string, unknown>;
  [key: string]: unknown;
}

/** The request as logged, with REDACTED_QUERY_PARAMS masked (a copy; the request is untouched). */
export function redactRequestQuery<T extends SerializedRequest>(req: T): T {
  const copy: T = { ...req };
  if (typeof req.url === 'string' && req.url.includes('?')) {
    const [path, search] = req.url.split('?', 2) as [string, string];
    const params = new URLSearchParams(search);
    for (const key of REDACTED_QUERY_PARAMS) {
      if (params.has(key)) params.set(key, '[Redacted]');
    }
    copy.url = `${path}?${params.toString()}`;
  }
  if (req.query && typeof req.query === 'object') {
    copy.query = Object.fromEntries(
      Object.entries(req.query).map(([key, value]) => [
        key,
        REDACTED_QUERY_PARAMS.includes(key) ? '[Redacted]' : value,
      ]),
    );
  }
  return copy;
}

/** Docker probes GET /health every few seconds without an id; gateway calls send one. */
function isAnonymousHealthCheck(req: IncomingMessage): boolean {
  return (req.url ?? '').startsWith('/health') && !hasClientRequestId(req);
}

/**
 * One JSON object per line with the data-model.md LogRecord keys: `time` (ISO), `level` (label),
 * `service`, `requestId` (inside a request), `msg` (contracts/routing-and-logging.md).
 */
export function createLoggerModule(service: ComponentName, options: LoggingOptions): DynamicModule {
  return LoggerModule.forRoot({
    pinoHttp: [
      {
        level: options.level ?? 'info',
        base: { service },
        messageKey: 'msg',
        timestamp: pino.stdTimeFunctions.isoTime,
        formatters: { level: (label) => ({ level: label }) },
        redact: { paths: REDACTED_PATHS, censor: '[Redacted]' },
        serializers: { req: redactRequestQuery },
        genReqId: (req: IncomingMessage, res: ServerResponse) => ensureRequestId(req, res),
        // quietReqLogger binds only the id to every log written while handling the request,
        // under the LogRecord key `requestId` instead of pino-http's default `reqId`.
        quietReqLogger: true,
        customAttributeKeys: { reqId: 'requestId' },
        autoLogging: { ignore: isAnonymousHealthCheck },
      },
      options.destination ?? pino.destination(1),
    ],
  });
}

/** For services that write structured log lines (bound to the current `requestId`). */
export { PinoLogger } from 'nestjs-pino';
