import type { IncomingMessage, ServerResponse } from 'node:http';

import { ERROR_CODES } from '@echo-lingo/contracts';
import { sendErrorResponse } from '@echo-lingo/nest-common';
import type { NestMiddleware, OnApplicationShutdown } from '@nestjs/common';
import { Inject, Injectable, Logger, Module } from '@nestjs/common';

import { MemoryRateLimitStore, RedisRateLimitStore } from './rate-limit.store';
import type { RateLimitStore } from './rate-limit.store';

export interface RateLimitOptions {
  /** `RATE_LIMIT_PER_MINUTE` (default 100) per client IP (FR-013, research R6). */
  perMinute: number;
}

export const RATE_LIMIT_OPTIONS = Symbol('RATE_LIMIT_OPTIONS');
export const RATE_LIMIT_STORE = Symbol('RATE_LIMIT_STORE');

const WINDOW_MS = 60_000;
const DEFAULT_PER_MINUTE = 100;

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
    // The gateway's own /health is polled by Docker and must never be throttled.
    if ((req.originalUrl ?? req.url ?? '').startsWith('/health')) return next();
    const key = `rate-limit:${req.ip ?? req.socket.remoteAddress ?? 'unknown'}`;
    try {
      const { count, resetMs } = await this.store.hit(key, WINDOW_MS);
      if (count > this.options.perMinute) {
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
    } catch (error) {
      this.logger.warn(`rate limit store unavailable, request allowed: ${String(error)}`);
    }
    next();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.store.close?.();
  }
}

function readPerMinute(env: NodeJS.ProcessEnv): number {
  const value = Number(env.RATE_LIMIT_PER_MINUTE);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_PER_MINUTE;
}

@Module({
  providers: [
    RateLimitMiddleware,
    { provide: RATE_LIMIT_OPTIONS, useFactory: () => ({ perMinute: readPerMinute(process.env) }) },
    {
      provide: RATE_LIMIT_STORE,
      useFactory: (): RateLimitStore =>
        process.env.REDIS_URL
          ? new RedisRateLimitStore(process.env.REDIS_URL)
          : new MemoryRateLimitStore(),
    },
  ],
  exports: [RateLimitMiddleware, RATE_LIMIT_OPTIONS, RATE_LIMIT_STORE],
})
export class RateLimitModule {}
