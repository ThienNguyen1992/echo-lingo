import type { IncomingMessage, ServerResponse } from 'node:http';

import { ERROR_CODES } from '@echo-lingo/contracts';
import { APP_CONFIG, sendErrorResponse } from '@echo-lingo/nest-common';
import type { NestMiddleware, OnApplicationShutdown } from '@nestjs/common';
import { Inject, Injectable, Logger, Module } from '@nestjs/common';

import { pathOf } from '../auth/public-routes';
import type { GatewayConfig } from '../config/env.schema';

import { RedisRateLimitStore } from './rate-limit.store';
import type { RateLimitStore } from './rate-limit.store';

export interface RateLimitOptions {
  /** `RATE_LIMIT_PER_MINUTE` (default 100) per client IP (FR-013, research R6). */
  perMinute: number;
}

export const RATE_LIMIT_OPTIONS = Symbol('RATE_LIMIT_OPTIONS');
export const RATE_LIMIT_STORE = Symbol('RATE_LIMIT_STORE');

const WINDOW_MS = 60_000;

/**
 * Named, stricter limit for the endpoints that check a password or finish a Google sign-in
 * (FR-018, SC-008, 002 research R8): 5 per minute per client IP, counted apart from the general limit.
 */
export const AUTH_LIMIT = {
  name: 'auth',
  perMinute: 5,
  routes: [
    { method: 'POST', path: '/api/auth/login' },
    { method: 'GET', path: '/api/auth/google/callback' },
  ],
} as const;

/**
 * Feature 008: one scored attempt every few seconds is plenty for a person, and scoring is the
 * most expensive call of the platform, so it has its own counter: 20 per minute per client IP.
 */
export const ASSESS_LIMIT = {
  name: 'assess',
  perMinute: 20,
  routes: [
    { method: 'POST', path: '/api/pronunciation/assess' },
    // Feature 012: Say it again scores a recording too, so it shares the same counter.
    { method: 'POST', path: '/api/pronunciation/assess/custom' },
  ],
} as const;

/**
 * Feature 015: deleting the account checks a password and cannot be undone, so wrong guesses are
 * slowed down: 5 per minute per client IP, counted apart from the other limits.
 */
export const ACCOUNT_DELETE_LIMIT = {
  name: 'account-delete',
  perMinute: 5,
  routes: [{ method: 'DELETE', path: '/api/users/me' }],
} as const;

const NAMED_LIMITS = [AUTH_LIMIT, ASSESS_LIMIT, ACCOUNT_DELETE_LIMIT] as const;

function namedLimitsFor(method: string | undefined, url: string) {
  const path = pathOf(url);
  return NAMED_LIMITS.filter((limit) =>
    limit.routes.some((route) => route.method === method && route.path === path),
  );
}

type ClientRequest = IncomingMessage & { ip?: string; originalUrl?: string };

/**
 * Counts every request to the gateway (proxied routes and /api/health) per client IP and
 * answers 429 RATE_LIMITED with `retry-after` once the limit is reached. A middleware rather
 * than @nestjs/throttler's guard, because guards never see the proxied routes. If Redis is
 * down the request is let through (fail open) — availability over strict limits.
 */
@Injectable()
export class RateLimitMiddleware implements NestMiddleware, OnApplicationShutdown {
  private readonly logger = new Logger(RateLimitMiddleware.name);

  constructor(
    @Inject(RATE_LIMIT_OPTIONS) private readonly options: RateLimitOptions,
    @Inject(RATE_LIMIT_STORE) private readonly store: RateLimitStore,
  ) {}

  async use(req: ClientRequest, res: ServerResponse, next: () => void): Promise<void> {
    const url = req.originalUrl ?? req.url ?? '';
    // The gateway's own /health is polled by Docker and must never be throttled.
    if (url.startsWith('/health')) return next();
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const limits = [{ key: `rate-limit:${ip}`, perMinute: this.options.perMinute }];
    for (const named of namedLimitsFor(req.method, url)) {
      limits.push({ key: `rate-limit:${named.name}:${ip}`, perMinute: named.perMinute });
    }
    try {
      for (const { key, perMinute } of limits) {
        const { count, resetMs } = await this.store.hit(key, WINDOW_MS);
        if (count > perMinute) {
          res.setHeader('retry-after', String(Math.max(1, Math.ceil(resetMs / 1000))));
          sendErrorResponse(
            req,
            res,
            429,
            ERROR_CODES.RATE_LIMITED,
            'Too many requests, try again later',
          );
          return;
        }
      }
    } catch (error) {
      this.logger.warn(`rate limit store unavailable, request allowed: ${String(error)}`);
    }
    next();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.store.close?.();
  }
}

@Module({
  providers: [
    RateLimitMiddleware,
    {
      provide: RATE_LIMIT_OPTIONS,
      inject: [APP_CONFIG],
      useFactory: (config: GatewayConfig): RateLimitOptions => ({
        perMinute: config.RATE_LIMIT_PER_MINUTE,
      }),
    },
    {
      // Tests replace it with MemoryRateLimitStore (same counting rules, no Redis needed).
      provide: RATE_LIMIT_STORE,
      inject: [APP_CONFIG],
      useFactory: (config: GatewayConfig): RateLimitStore =>
        new RedisRateLimitStore(config.REDIS_URL),
    },
  ],
  exports: [RateLimitMiddleware, RATE_LIMIT_OPTIONS, RATE_LIMIT_STORE],
})
export class RateLimitModule {}
