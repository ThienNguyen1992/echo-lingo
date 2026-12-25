import type { ClientRequest, IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

import {
  AUDIO_MAX_BYTES,
  CONVERSATION_ERROR_CODES,
  ERROR_CODES,
  REQUEST_ID_HEADER,
} from '@echo-lingo/contracts';
import { APP_CONFIG, ensureRequestId, sendErrorResponse } from '@echo-lingo/nest-common';
import type { NestMiddleware } from '@nestjs/common';
import { Inject, Injectable, Module } from '@nestjs/common';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { RequestHandler } from 'http-proxy-middleware';

import { forwardUserId } from '../auth/user-id.interceptor';
import type { GatewayConfig } from '../config/env.schema';

import { buildRoutingTable, matchRoute } from './routes';

export interface ProxyOptions {
  /** Max idle time waiting for the upstream before answering 504 (default 10 s). */
  timeoutMs: number;
  /**
   * Feature 003: `POST /api/sessions` waits for the partner's opener (up to 15 s in
   * conversation-svc), so it gets a longer budget than other routes.
   */
  sessionStartTimeoutMs: number;
  /**
   * Feature 014: `POST /api/weaknesses/practice` writes a topic (up to two model calls of 10 s) and
   * then waits for the opener (15 s), so a shorter budget would answer 504 for a session that is made.
   * Writing a topic (feature 005) waits for the same calls: conversation-svc must answer first, because
   * its 503 has the message and the retry the learner needs.
   */
  practiceStartTimeoutMs: number;
}

export const PROXY_OPTIONS = Symbol('PROXY_OPTIONS');

const TIMED_OUT = Symbol('echo-lingo.proxyTimedOut');

type ProxiedRequest = IncomingMessage & { [TIMED_OUT]?: boolean; originalUrl?: string };

/**
 * API Gateway / Facade pattern (https://refactoring.guru/design-patterns/facade): one public
 * entry point hides the internal services. For each route in `routes.ts` it rewrites the path,
 * sets `x-user-id` from the verified token only (JwtAuthGuard runs first), forwards `x-request-id`, and turns upstream failures into the uniform
 * ErrorResponse (unreachable → 503 UPSTREAM_UNAVAILABLE, too slow → 504 UPSTREAM_TIMEOUT).
 * Paths without a route (e.g. /api/health) fall through to the gateway's own controllers.
 */
@Injectable()
export class ProxyMiddleware implements NestMiddleware {
  private readonly proxies = new Map<string, RequestHandler>();

  constructor(
    @Inject(PROXY_OPTIONS) private readonly options: ProxyOptions,
    @Inject(APP_CONFIG) config: GatewayConfig,
  ) {
    for (const component of buildRoutingTable(config)) {
      if (component.baseUrl) this.proxies.set(component.name, this.createProxy(component.baseUrl));
    }
  }

  use(req: ProxiedRequest, res: ServerResponse, next: (error?: unknown) => void): void {
    const url = req.originalUrl ?? req.url ?? '';
    if (refuseBeforeProxy(req, res, url)) return;
    const match = matchRoute(url);
    const proxy = match && this.proxies.get(match.route.service);
    if (!match || !proxy) {
      next();
      return;
    }
    ensureRequestId(req, res);
    req.url = match.upstreamUrl;
    void proxy(req, res, next);
  }

  private createProxy(target: string): RequestHandler {
    return createProxyMiddleware<ProxiedRequest, ServerResponse>({
      target,
      changeOrigin: true,
      on: {
        proxyReq: (proxyReq: ClientRequest, req: ProxiedRequest) => {
          forwardUserId(proxyReq, req);
          proxyReq.setHeader(REQUEST_ID_HEADER, ensureRequestId(req));
          const timeoutMs = budgetFor(req.method, req.originalUrl ?? '', this.options);
          proxyReq.setTimeout(timeoutMs, () => {
            req[TIMED_OUT] = true;
            proxyReq.destroy(new Error(`upstream timed out after ${timeoutMs} ms`));
          });
        },
        error: (_error: Error, req: ProxiedRequest, res: ServerResponse | Socket) => {
          if (!('setHeader' in res)) return;
          if (req[TIMED_OUT]) {
            sendErrorResponse(
              req,
              res,
              504,
              ERROR_CODES.UPSTREAM_TIMEOUT,
              'The service took too long to answer',
            );
          } else {
            sendErrorResponse(
              req,
              res,
              503,
              ERROR_CODES.UPSTREAM_UNAVAILABLE,
              'The service is unavailable',
            );
          }
        },
      },
    });
  }
}

/**
 * Answers 404 for a route that is not public (turns go through the socket only, research R12) and
 * 413 for a recording that is too big (feature 008: none of it reaches pronunciation-svc).
 * Returns true when it answered.
 */
function refuseBeforeProxy(req: ProxiedRequest, res: ServerResponse, url: string): boolean {
  if (isInternalOnly(req.method, url)) {
    sendErrorResponse(req, res, 404, ERROR_CODES.NOT_FOUND, 'Not found');
    return true;
  }
  if (!isOversizedAssess(req.method, url, req.headers)) return false;
  sendErrorResponse(
    req,
    res,
    413,
    CONVERSATION_ERROR_CODES.AUDIO_TOO_LARGE,
    `Audio is larger than ${AUDIO_MAX_BYTES / (1024 * 1024)} MB`,
  );
  return true;
}

/**
 * `POST /api/sessions/:id/turns` (feature 003) and the host's own turn `turns/host` (feature 009): reachable
 * from the gateway's relay only. The page asks for a host turn over the socket (`mc:advance`).
 */
const INTERNAL_ONLY = /^\/api\/sessions\/[^/]+\/(?:turns(?:\/host)?|video-follow-ups)\/?(\?.*)?$/;

/**
 * Features 006 & 007: `/api/media/videos/*` and `/api/media/images/*` are for conversation-svc
 * only. A browser that could search or fetch them would spend the daily allowance (FR-032).
 */
const INTERNAL_MEDIA = /^\/api\/media\/(?:videos|images)(?:[/?].*)?$/;

const SESSION_START = /^\/api\/sessions\/?(\?.*)?$/;
const PRACTICE_START = /^\/api\/weaknesses\/practice\/?(\?.*)?$/;
const TOPIC_WRITE = /^\/api\/topics(?:[/?].*)?$/;

/** How long the gateway waits for the upstream: longer for the requests that wait for a model. */
export function budgetFor(method: string | undefined, url: string, options: ProxyOptions): number {
  if (method === 'POST' && SESSION_START.test(url)) return options.sessionStartTimeoutMs;
  if (method === 'POST' && PRACTICE_START.test(url)) return options.practiceStartTimeoutMs;
  if ((method === 'POST' || method === 'PATCH') && TOPIC_WRITE.test(url)) {
    return options.practiceStartTimeoutMs;
  }
  return options.timeoutMs;
}

/** `POST /api/pronunciation/assess` takes one recording: 10 MB plus room for the form framing. */
const ASSESS_PATH = /^\/api\/pronunciation\/assess(\/custom)?\/?(\?.*)?$/;
export const ASSESS_MAX_BODY_BYTES = AUDIO_MAX_BYTES + 64 * 1024;

export function isOversizedAssess(
  method: string | undefined,
  url: string,
  headers: IncomingMessage['headers'],
): boolean {
  if (method !== 'POST' || !ASSESS_PATH.test(url)) return false;
  const length = Number(headers['content-length']);
  return Number.isFinite(length) && length > ASSESS_MAX_BODY_BYTES;
}

export function isInternalOnly(method: string | undefined, url: string): boolean {
  if (INTERNAL_MEDIA.test(url)) return true;
  return method === 'POST' && INTERNAL_ONLY.test(url);
}

@Module({
  providers: [
    ProxyMiddleware,
    {
      provide: PROXY_OPTIONS,
      useValue: {
        timeoutMs: 10_000,
        sessionStartTimeoutMs: 20_000,
        practiceStartTimeoutMs: 45_000,
      },
    },
  ],
  exports: [ProxyMiddleware, PROXY_OPTIONS],
})
export class ProxyModule {}
