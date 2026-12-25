import type { KeyObject } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  AccessTokenClaims,
  ERROR_CODES,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import { APP_CONFIG, sendErrorResponse } from '@echo-lingo/nest-common';
import type { NestMiddleware } from '@nestjs/common';
import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import { jwtVerify } from 'jose';

import type { GatewayConfig } from '../config/env.schema';

import { DeletedUserConsumer } from './deleted-user.consumer';
import { DeletedUserStore, RedisDeletedUserStore } from './deleted-user.store';
import { requiresAuth } from './public-routes';
import { setVerifiedUserId } from './user-id.interceptor';

const BEARER = /^Bearer ([A-Za-z0-9_.-]+)$/;

type GatewayRequest = IncomingMessage & { originalUrl?: string };

/**
 * Checks the access token on every non-public route (T036): EdDSA signature with
 * `JWT_PUBLIC_KEY`, issuer, audience and expiry (data-model.md AccessTokenClaims), without
 * calling user-svc. Missing, invalid or expired → 401 UNAUTHENTICATED. A Nest middleware rather
 * than a guard (the task's name is kept), because guards never see the proxied routes.
 */
@Injectable()
export class JwtAuthGuard implements NestMiddleware {
  private readonly logger = new Logger(JwtAuthGuard.name);
  private readonly publicKey: KeyObject;

  constructor(
    @Inject(APP_CONFIG) config: Pick<GatewayConfig, 'JWT_PUBLIC_KEY'>,
    private readonly deleted: DeletedUserStore,
  ) {
    this.publicKey = config.JWT_PUBLIC_KEY;
  }

  async use(req: GatewayRequest, res: ServerResponse, next: () => void): Promise<void> {
    // A client never chooses its identity, on public routes either.
    Reflect.deleteProperty(req.headers, USER_ID_HEADER);
    if (!requiresAuth(req.method, req.originalUrl ?? req.url ?? '')) return next();

    const claims = await this.verify(req.headers.authorization);
    if (!claims) {
      res.setHeader('www-authenticate', 'Bearer');
      sendErrorResponse(req, res, 401, ERROR_CODES.UNAUTHENTICATED, 'Sign in to continue');
      return;
    }
    setVerifiedUserId(req, claims.sub);
    next();
  }

  /** The token's claims, or undefined when it is missing, forged, expired or malformed. */
  async verify(authorization: string | undefined): Promise<AccessTokenClaims | undefined> {
    const token = BEARER.exec(authorization ?? '')?.[1];
    if (!token) return undefined;
    try {
      const { payload } = await jwtVerify(token, this.publicKey, {
        algorithms: ['EdDSA'],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const claims = AccessTokenClaims.safeParse(payload);
      if (!claims.success || (await this.isDeletedLearner(claims.data.sub))) return undefined;
      return claims.data;
    } catch {
      return undefined;
    }
  }

  /**
   * True when the account was deleted (feature 015 FR-009). If the marker store is down the token
   * is accepted, as the rate limiter does (availability over strictness): it expires in at most
   * 15 minutes, a known limit written in ADR 0020.
   */
  private async isDeletedLearner(userId: string): Promise<boolean> {
    try {
      return await this.deleted.isDeleted(userId);
    } catch (error) {
      this.logger.warn(`deleted-learner marker unavailable, token accepted: ${String(error)}`);
      return false;
    }
  }
}

@Module({
  providers: [
    JwtAuthGuard,
    DeletedUserConsumer,
    {
      // Tests replace it with MemoryDeletedUserStore (no Redis needed).
      provide: DeletedUserStore,
      inject: [APP_CONFIG],
      useFactory: (config: Pick<GatewayConfig, 'REDIS_URL'>): DeletedUserStore =>
        new RedisDeletedUserStore(config.REDIS_URL),
    },
  ],
  exports: [JwtAuthGuard, DeletedUserStore],
})
export class AuthModule {}
