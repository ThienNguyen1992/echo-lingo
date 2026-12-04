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
  'res.headers["set-cookie"]',
];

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
