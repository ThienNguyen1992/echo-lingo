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
import { Inject, Injectable, Module } from '@nestjs/common';
import { jwtVerify } from 'jose';

import type { GatewayConfig } from '../config/env.schema';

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
  private readonly publicKey: KeyObject;

  constructor(@Inject(APP_CONFIG) config: Pick<GatewayConfig, 'JWT_PUBLIC_KEY'>) {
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
      return claims.success ? claims.data : undefined;
    } catch {
      return undefined;
    }
  }
}

@Module({ providers: [JwtAuthGuard], exports: [JwtAuthGuard] })
export class AuthModule {}
