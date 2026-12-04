import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

import { REQUEST_ID_HEADER, REQUEST_ID_PATTERN } from '@echo-lingo/contracts';

/**
 * data-model.md RequestContext.requestId: a client value matching `^[A-Za-z0-9-]{8,64}$` is kept,
 * anything else (missing, too short/long, other characters) is replaced by a new UUID v4.
 */
export function resolveRequestId(value: string | string[] | undefined): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && REQUEST_ID_PATTERN.test(candidate) ? candidate : randomUUID();
}

const RESOLVED = Symbol('echo-lingo.requestId');
const FROM_CLIENT = Symbol('echo-lingo.requestIdFromClient');

interface CorrelatedRequest {
  headers: IncomingHttpHeaders;
  [RESOLVED]?: string;
  [FROM_CLIENT]?: boolean;
}

interface HeaderSettable {
  setHeader(name: string, value: string): unknown;
  headersSent?: boolean;
}

/**
 * Resolves the request id once per request and makes every layer agree on it: the request
 * header (read by the logger and forwarded by the proxy), the response header (echoed to the
 * client) and the returned value (stored in the CLS context). Safe to call more than once.
 */
export function ensureRequestId(req: object, res?: HeaderSettable): string {
  const request = req as CorrelatedRequest;
  let id = request[RESOLVED];
  if (!id) {
    const incoming = request.headers[REQUEST_ID_HEADER];
    id = resolveRequestId(incoming);
    request[FROM_CLIENT] = id === (Array.isArray(incoming) ? incoming[0] : incoming);
    request[RESOLVED] = id;
    request.headers[REQUEST_ID_HEADER] = id;
  }
  if (res && !res.headersSent) res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

/** True when the caller sent its own valid id (the gateway always does for internal calls). */
export function hasClientRequestId(req: object): boolean {
  return (req as CorrelatedRequest)[FROM_CLIENT] === true;
}
