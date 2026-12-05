import type { AuthProvider, GoogleSignInError } from '@echo-lingo/contracts';

/** The person an external provider vouched for. Only built from a fully verified ID token. */
export interface ExternalIdentity {
  provider: AuthProvider;
  /** The provider's permanent account id (Google `sub`); never changes, unlike the email. */
  subject: string;
  /** Verified by the provider (`email_verified === true`), not yet normalised. */
  email: string;
  name: string | null;
  picture: string | null;
}

/** The secrets bound to one sign-in attempt; kept in the signed `el_oidc` cookie meanwhile. */
export interface OidcChecks {
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface AuthorizationRequest extends OidcChecks {
  /** Where the browser is sent to sign in with the provider. */
  url: URL;
}

/** A sign-in with the provider that ended without a usable identity. */
export class ExternalSignInError extends Error {
  constructor(
    /** One of contracts' GOOGLE_SIGN_IN_ERRORS: it becomes `?error=` of the web callback page. */
    readonly code: Exclude<GoogleSignInError, 'INTERNAL_ERROR'>,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'ExternalSignInError';
  }
}

/**
 * Strategy pattern: one way of signing in with an outside account. Google (OpenID Connect) is the
 * only strategy today; another provider would be one more implementation, with no change to the
 * controller or to the account-linking rules.
 */
export abstract class ExternalIdentityProvider {
  abstract readonly provider: AuthProvider;

  /** Fresh state, nonce and PKCE verifier, and the provider URL that carries them. */
  abstract authorizationRequest(): Promise<AuthorizationRequest>;

  /**
   * Exchanges the code of the callback URL and verifies the ID token against `checks`.
   * Throws ExternalSignInError (CANCELLED, OIDC_STATE_INVALID, GOOGLE_EMAIL_UNVERIFIED,
   * GOOGLE_UNAVAILABLE).
   */
  abstract complete(callbackUrl: URL, checks: OidcChecks): Promise<ExternalIdentity>;
}
