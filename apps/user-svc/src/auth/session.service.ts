import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { AUTH_ERROR_CODES, REFRESH_TOKEN_TTL_SECONDS } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { HttpStatus, Injectable } from '@nestjs/common';

import type { RefreshTokenRecord } from '../persistence/records';
import { RefreshTokenRepository } from '../persistence/refresh-token.repository';

import { AuthAudit } from './auth-audit';

export interface IssuedRefreshToken {
  /** Opaque value for the `el_rt` cookie; only its SHA-256 is stored. */
  token: string;
  expiresAt: Date;
}

export interface RotatedSession {
  userId: string;
  refreshToken: IssuedRefreshToken;
}

/** SHA-256 hex, as stored in data-model.md RefreshToken.tokenHash. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export const sessionExpired = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    AUTH_ERROR_CODES.SESSION_EXPIRED,
    'Your session has ended, please sign in again',
  );

export const sessionReused = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    AUTH_ERROR_CODES.SESSION_REUSED,
    'This session was already used; every session has been signed out',
  );

/**
 * Sessions of a learner = refresh-token families (research R3, data-model.md RefreshToken):
 * `active` → refresh → `replaced` (a new token, expiry now + 7 days: a sliding window);
 * `active` → sign-out → `revoked`; `active` → time → `expired`. Presenting a replaced or revoked
 * token means it was stolen or replayed: every token of the learner is revoked (FR-008).
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly audit: AuthAudit,
  ) {}

  /** A new family: one per sign-in. */
  async start(userId: string, now: Date = new Date()): Promise<IssuedRefreshToken> {
    const issued = newToken(now);
    await this.refreshTokens.create({
      userId,
      familyId: randomUUID(),
      tokenHash: hashRefreshToken(issued.token),
      expiresAt: issued.expiresAt,
    });
    return issued;
  }

  /** Rotation; throws SESSION_EXPIRED (unknown/expired) or SESSION_REUSED (replay). */
  async rotate(token: string | undefined, now: Date = new Date()): Promise<RotatedSession> {
    const current = token ? await this.refreshTokens.findByHash(hashRefreshToken(token)) : null;
    if (!current) throw sessionExpired();
    if (current.replacedById || current.revokedAt) await this.reuseDetected(current, now);
    if (current.expiresAt.getTime() <= now.getTime()) throw sessionExpired();

    const issued = newToken(now);
    const next = await this.refreshTokens.rotate(current.id, {
      userId: current.userId,
      familyId: current.familyId,
      tokenHash: hashRefreshToken(issued.token),
      expiresAt: issued.expiresAt,
    });
    // Another request rotated the same token first: the same token was presented twice.
    if (!next) await this.reuseDetected(current, now);
    return { userId: current.userId, refreshToken: issued };
  }

  /**
   * Sign-out of this device. Unknown, expired or already revoked tokens are fine (idempotent).
   * Returns the learner whose session ended, if one did.
   */
  async end(token: string | undefined, now: Date = new Date()): Promise<string | null> {
    if (!token) return null;
    const current = await this.refreshTokens.findByHash(hashRefreshToken(token));
    if (!current || current.revokedAt) return null;
    await this.refreshTokens.revoke(current.id, now);
    return current.userId;
  }

  /** Every session of the learner ends (reuse detected). */
  endAll(userId: string, now: Date = new Date()): Promise<number> {
    return this.refreshTokens.revokeAllForUser(userId, now);
  }

  private async reuseDetected(token: RefreshTokenRecord, now: Date): Promise<never> {
    await this.endAll(token.userId, now);
    this.audit.record('refresh.reuse', {
      userId: token.userId,
      reason: AUTH_ERROR_CODES.SESSION_REUSED,
    });
    throw sessionReused();
  }
}

function newToken(now: Date): IssuedRefreshToken {
  return {
    token: randomBytes(32).toString('base64url'),
    expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000),
  };
}
