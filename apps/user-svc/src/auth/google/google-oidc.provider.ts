import { AUTH_ERROR_CODES } from '@echo-lingo/contracts';
import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import * as oidc from 'openid-client';

import type { UserConfig } from '../../config/env.schema';

import { ExternalIdentityProvider, ExternalSignInError } from './external-identity-provider';
import type {
  AuthorizationRequest,
  ExternalIdentity,
  OidcChecks,
} from './external-identity-provider';

type GoogleConfig = Pick<
  UserConfig,
  'GOOGLE_ISSUER' | 'GOOGLE_CLIENT_ID' | 'GOOGLE_CLIENT_SECRET' | 'GOOGLE_REDIRECT_URI'
>;

/** Requests to Google give up after this long (then GOOGLE_UNAVAILABLE). */
const GOOGLE_TIMEOUT_SECONDS = 10;

/**
 * Adapter pattern: ExternalIdentityProvider on `openid-client` (research R4). Authorization Code
 * flow with PKCE S256, `state` and `nonce`; the library verifies the ID token (signature from the
 * provider's JWKS, `iss`, `aud`, `exp`, `nonce`). Only `email_verified === true` is accepted.
 */
@Injectable()
export class GoogleOidcProvider extends ExternalIdentityProvider {
  readonly provider = 'google' as const;
  private readonly logger = new Logger(GoogleOidcProvider.name);
  private configuration?: Promise<oidc.Configuration>;

  constructor(@Inject(APP_CONFIG) private readonly config: GoogleConfig) {
    super();
  }

  async authorizationRequest(): Promise<AuthorizationRequest> {
    const configuration = await this.discover();
    const checks: OidcChecks = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      codeVerifier: oidc.randomPKCECodeVerifier(),
    };
    const url = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.config.GOOGLE_REDIRECT_URI,
      scope: 'openid email profile',
      code_challenge: await oidc.calculatePKCECodeChallenge(checks.codeVerifier),
      code_challenge_method: 'S256',
      state: checks.state,
      nonce: checks.nonce,
      // Lets the learner pick the account instead of silently reusing the last one.
      prompt: 'select_account',
    });
    return { ...checks, url };
  }

  async complete(callbackUrl: URL, checks: OidcChecks): Promise<ExternalIdentity> {
    const configuration = await this.discover();
    let claims: oidc.IDToken | undefined;
    try {
      const tokens = await oidc.authorizationCodeGrant(configuration, callbackUrl, {
        pkceCodeVerifier: checks.codeVerifier,
        expectedState: checks.state,
        expectedNonce: checks.nonce,
        idTokenExpected: true,
      });
      claims = tokens.claims();
    } catch (error) {
      throw this.signInError(error);
    }
    return identityFrom(claims);
  }

  /** Discovery once; a failed discovery is retried on the next sign-in. */
  private discover(): Promise<oidc.Configuration> {
    this.configuration ??= oidc
      .discovery(
        new URL(this.config.GOOGLE_ISSUER),
        this.config.GOOGLE_CLIENT_ID,
        this.config.GOOGLE_CLIENT_SECRET,
        undefined,
        {
          timeout: GOOGLE_TIMEOUT_SECONDS,
          // Only the test/mock issuer is plain http; Google itself is https.
          execute: this.config.GOOGLE_ISSUER.startsWith('http:')
            ? [oidc.allowInsecureRequests]
            : [],
        },
      )
      .catch((error: unknown) => {
        this.configuration = undefined;
        this.logger.warn(`Google discovery failed: ${describe(error)}`);
        throw unavailable(error);
      });
    return this.configuration;
  }

  /** What went wrong, in the terms of contracts/auth-api.md (never the raw library message). */
  private signInError(error: unknown): ExternalSignInError {
    if (error instanceof oidc.AuthorizationResponseError) {
      // The learner pressed "Cancel" on Google, or Google refused the request.
      return new ExternalSignInError(
        error.error === 'access_denied'
          ? AUTH_ERROR_CODES.CANCELLED
          : AUTH_ERROR_CODES.OIDC_STATE_INVALID,
        'Google did not sign the learner in',
        { cause: error },
      );
    }
    if (isNetworkError(error)) {
      this.logger.warn(`Google could not be reached: ${describe(error)}`);
      return unavailable(error);
    }
    // A used or forged code, a wrong nonce/audience/issuer, an expired or badly signed ID token.
    this.logger.warn(`Google sign-in refused: ${describe(error)}`);
    return new ExternalSignInError(
      AUTH_ERROR_CODES.OIDC_STATE_INVALID,
      'The answer from Google could not be verified',
      { cause: error },
    );
  }
}

function identityFrom(claims: oidc.IDToken | undefined): ExternalIdentity {
  if (!claims) {
    throw new ExternalSignInError(AUTH_ERROR_CODES.OIDC_STATE_INVALID, 'Google sent no ID token');
  }
  const email = typeof claims['email'] === 'string' ? claims['email'] : null;
  if (!email || claims['email_verified'] !== true) {
    throw new ExternalSignInError(
      AUTH_ERROR_CODES.GOOGLE_EMAIL_UNVERIFIED,
      'Google has not verified this email address',
    );
  }
  return {
    provider: 'google',
    subject: claims.sub,
    email,
    name: textClaim(claims['name']),
    picture: urlClaim(claims['picture']),
  };
}

function textClaim(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function urlClaim(value: unknown): string | null {
  return typeof value === 'string' && /^https:\/\//.test(value) ? value : null;
}

const unavailable = (cause: unknown) =>
  new ExternalSignInError(AUTH_ERROR_CODES.GOOGLE_UNAVAILABLE, 'Google is not reachable', {
    cause,
  });

/** fetch() failures (DNS, refused, timeout) and 5xx answers of Google. */
function isNetworkError(error: unknown): boolean {
  if (error instanceof oidc.ResponseBodyError) return error.status >= 500;
  if (error instanceof TypeError) return true;
  const name = (error as { name?: unknown } | null)?.name;
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  const cause = (error as { cause?: unknown } | null)?.cause;
  return cause !== undefined && cause !== error && isNetworkError(cause);
}

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${code}: ${error.message}` : error.message;
}
