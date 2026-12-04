import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { REFRESH_TOKEN_TTL_SECONDS } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { RefreshTokenRepository } from '../persistence/refresh-token.repository';

export interface IssuedRefreshToken {
  /** Opaque value for the `el_rt` cookie; only its SHA-256 is stored. */
  token: string;
  expiresAt: Date;
}

/** SHA-256 hex, as stored in data-model.md RefreshToken.tokenHash. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Sessions of a learner = refresh-token families (research R2). A sign-in starts a new family;
 * rotation, reuse detection and sign-out come with User Story 2.
 */
@Injectable()
export class SessionService {
  constructor(private readonly refreshTokens: RefreshTokenRepository) {}

  async start(userId: string, now: Date = new Date()): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
    await this.refreshTokens.create({
      userId,
      familyId: randomUUID(),
      tokenHash: hashRefreshToken(token),
      expiresAt,
    });
    return { token, expiresAt };
  }
}
