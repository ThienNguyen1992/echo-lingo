import type { ClientRequest, IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';

import { ERROR_CODES, REQUEST_ID_HEADER } from '@echo-lingo/contracts';
import { APP_CONFIG, ensureRequestId, sendErrorResponse } from '@echo-lingo/nest-common';
import type { NestMiddleware } from '@nestjs/common';
import { Inject, Injectable, Module } from '@nestjs/common';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { RequestHandler } from 'http-proxy-middleware';

import type { GatewayConfig } from '../config/env.schema';

import { buildRoutingTable, matchRoute } from './routes';

export interface ProxyOptions {
  /** Max idle time waiting for the upstream before answering 504 (default 10 s). */
  timeoutMs: number;
}

export const PROXY_OPTIONS = Symbol('PROXY_OPTIONS');

/** Never trust a client-supplied identity: feature 002 sets it from the verified token. */
const USER_ID_HEADER = 'x-user-id';
const TIMED_OUT = Symbol('echo-lingo.proxyTimedOut');

type ProxiedRequest = IncomingMessage & { [TIMED_OUT]?: boolean; originalUrl?: string };

/**
 * API Gateway / Facade pattern (https://refactoring.guru/design-patterns/facade): one public
 * entry point hides the internal services. For each route in `routes.ts` it rewrites the path,
 * drops `x-user-id`, forwards `x-request-id`, and turns upstream failures into the uniform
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
    const match = matchRoute(req.originalUrl ?? req.url ?? '');
    const proxy = match && this.proxies.get(match.route.service);
    if (!match || !proxy) {
      next();
      return;
    }
    ensureRequestId(req, res);
    Reflect.deleteProperty(req.headers, USER_ID_HEADER);
    req.url = match.upstreamUrl;
    void proxy(req, res, next);
  }

  private createProxy(target: string): RequestHandler {
    const { timeoutMs } = this.options;
    return createProxyMiddleware<ProxiedRequest, ServerResponse>({
      target,
      changeOrigin: true,
      on: {
        proxyReq: (proxyReq: ClientRequest, req: ProxiedRequest) => {
          proxyReq.removeHeader(USER_ID_HEADER);
          proxyReq.setHeader(REQUEST_ID_HEADER, ensureRequestId(req));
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

@Module({
  providers: [ProxyMiddleware, { provide: PROXY_OPTIONS, useValue: { timeoutMs: 10_000 } }],
  exports: [ProxyMiddleware, PROXY_OPTIONS],
})
export class ProxyModule {}
