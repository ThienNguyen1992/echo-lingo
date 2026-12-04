import type { KeyObject } from 'node:crypto';

import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TTL_SECONDS,
  AccessTokenClaims,
} from '@echo-lingo/contracts';
import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';

import type { UserConfig } from '../config/env.schema';

export const ACCESS_TOKEN_ALG = 'EdDSA';

/** What the access token says about the learner (data-model.md AccessTokenClaims). */
export interface AccessTokenSubject {
  userId: string;
  onboardingCompleted: boolean;
}

export interface SignedAccessToken {
  token: string;
  claims: AccessTokenClaims;
}

/**
 * Issues the 15-minute EdDSA access tokens (research R1). Only user-svc holds the private key;
 * the gateway verifies with the public key, so a token is checked without calling user-svc.
 */
@Injectable()
export class TokenService {
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;

  constructor(@Inject(APP_CONFIG) config: Pick<UserConfig, 'JWT_PRIVATE_KEY' | 'JWT_PUBLIC_KEY'>) {
    this.privateKey = config.JWT_PRIVATE_KEY;
    this.publicKey = config.JWT_PUBLIC_KEY;
  }

  async sign(subject: AccessTokenSubject, now: Date = new Date()): Promise<SignedAccessToken> {
    const iat = Math.floor(now.getTime() / 1000);
    const claims: AccessTokenClaims = {
      sub: subject.userId,
      iss: ACCESS_TOKEN_ISSUER,
      aud: ACCESS_TOKEN_AUDIENCE,
      iat,
      exp: iat + ACCESS_TOKEN_TTL_SECONDS,
      onb: subject.onboardingCompleted,
    };
    const token = await new SignJWT({ onb: claims.onb })
      .setProtectedHeader({ alg: ACCESS_TOKEN_ALG, typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(claims.iss)
      .setAudience(claims.aud)
      .setIssuedAt(claims.iat)
      .setExpirationTime(claims.exp)
      .sign(this.privateKey);
    return { token, claims };
  }

  /**
   * Checks signature, algorithm, issuer, audience and expiry; throws (jose `JOSEError`) otherwise.
   * `now` exists for tests.
   */
  async verify(token: string, now: Date = new Date()): Promise<AccessTokenClaims> {
    const { payload } = await jwtVerify(token, this.publicKey, {
      algorithms: [ACCESS_TOKEN_ALG],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      currentDate: now,
    });
    return AccessTokenClaims.parse(payload);
  }
}
