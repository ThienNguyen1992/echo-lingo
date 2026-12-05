import { AUTH_ERROR_CODES, ERROR_CODES, OIDC_COOKIE } from '@echo-lingo/contracts';
import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Controller, Get, Inject, Logger, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import type { UserConfig } from '../../config/env.schema';
import { AuthAudit } from '../auth-audit';
import type { AuthEvent } from '../auth-audit';
import { AuthService } from '../auth.service';
import { setRefreshCookie } from '../refresh-cookie';

import { AccountLinkingService } from './account-linking.service';
import type { LinkOutcome } from './account-linking.service';
import { ExternalIdentityProvider, ExternalSignInError } from './external-identity-provider';
import {
  OIDC_TRANSACTION_TTL_SECONDS,
  clearOidcCookie,
  openOidcTransaction,
  relativeReturnTo,
  sealOidcTransaction,
  setOidcCookie,
} from './oidc-transaction.cookie';

type GoogleAuthConfig = Pick<
  UserConfig,
  'WEB_ORIGIN' | 'OIDC_COOKIE_SECRET' | 'GOOGLE_REDIRECT_URI'
>;

const AUDIT_EVENT = {
  signed_in: 'google.signin',
  created: 'google.created',
  linked: 'google.linked',
} as const satisfies Record<LinkOutcome, AuthEvent>;

/** The web page that turns `result` / `error` into words (T063). */
const WEB_CALLBACK_PATH = '/auth/callback';

/**
 * T061 (contracts/auth-api.md, research R4): the browser's round trip to Google. Both routes
 * answer with redirects; no token ever appears in a URL — the session comes as the `el_rt` cookie
 * and the web page then calls `/api/auth/refresh`.
 */
@Controller('auth/google')
export class GoogleAuthController {
  private readonly logger = new Logger(GoogleAuthController.name);
  /** States already answered (replay guard while their cookie could still be valid). */
  private readonly usedStates = new Map<string, number>();

  constructor(
    private readonly provider: ExternalIdentityProvider,
    private readonly linking: AccountLinkingService,
    private readonly auth: AuthService,
    private readonly audit: AuthAudit,
    @Inject(APP_CONFIG) private readonly config: GoogleAuthConfig,
  ) {}

  /** GET /api/auth/google/start?returnTo=/path → Google, with the signed `el_oidc` cookie. */
  @Get('start')
  async start(@Query('returnTo') returnTo: unknown, @Res() res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const request = await this.provider.authorizationRequest();
      const transaction = {
        state: request.state,
        nonce: request.nonce,
        codeVerifier: request.codeVerifier,
        returnTo: relativeReturnTo(returnTo),
        exp: Math.floor(Date.now() / 1000) + OIDC_TRANSACTION_TTL_SECONDS,
      };
      setOidcCookie(
        res,
        sealOidcTransaction(transaction, this.config.OIDC_COOKIE_SECRET),
        this.config.WEB_ORIGIN,
      );
      res.redirect(302, request.url.href);
    } catch (error) {
      // A top-level navigation: a JSON 503 would be a dead end, the web page explains instead.
      this.fail(res, error);
    }
  }

  /** GET /api/auth/google/callback?code&state → web `/auth/callback?result=…` + `el_rt`. */
  @Get('callback')
  async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    // One attempt per cookie, whatever happens next.
    clearOidcCookie(res, this.config.WEB_ORIGIN);
    try {
      const cookies = req.cookies as Record<string, string> | undefined;
      const transaction = openOidcTransaction(
        cookies?.[OIDC_COOKIE],
        req.query['state'],
        this.config.OIDC_COOKIE_SECRET,
      );
      this.useState(transaction.state, transaction.exp);
      const identity = await this.provider.complete(this.callbackUrl(req), transaction);
      const { user, outcome } = await this.linking.resolve(identity);
      this.audit.record(AUDIT_EVENT[outcome], { userId: user.id });
      const session = await this.auth.signIn(user);
      setRefreshCookie(res, session.refreshToken.token, this.config.WEB_ORIGIN);
      this.toWeb(res, { result: outcome, returnTo: transaction.returnTo });
    } catch (error) {
      this.fail(res, error);
    }
  }

  /** The URL Google redirected to (the gateway's), with the query user-svc received. */
  private callbackUrl(req: Request): URL {
    const url = new URL(this.config.GOOGLE_REDIRECT_URI);
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value === 'string') url.searchParams.set(key, value);
    }
    return url;
  }

  /** Throws OIDC_STATE_INVALID when this state was already answered (a replayed callback). */
  private useState(state: string, exp: number): void {
    const now = Date.now();
    for (const [used, expiresAt] of this.usedStates) {
      if (expiresAt <= now) this.usedStates.delete(used);
    }
    if (this.usedStates.has(state)) {
      throw new ExternalSignInError(
        AUTH_ERROR_CODES.OIDC_STATE_INVALID,
        'This sign-in was already used',
      );
    }
    this.usedStates.set(state, exp * 1000);
  }

  private fail(res: Response, error: unknown): void {
    if (error instanceof ExternalSignInError) {
      this.audit.record('google.refused', { reason: error.code });
      this.toWeb(res, { error: error.code });
      return;
    }
    this.logger.error(error instanceof Error ? error : String(error), 'Google sign-in crashed');
    this.toWeb(res, { error: ERROR_CODES.INTERNAL_ERROR });
  }

  private toWeb(
    res: Response,
    params: { result?: LinkOutcome; returnTo?: string | undefined; error?: string },
  ): void {
    const url = new URL(WEB_CALLBACK_PATH, this.config.WEB_ORIGIN);
    for (const [key, value] of Object.entries(params)) {
      if (value) url.searchParams.set(key, value);
    }
    res.redirect(302, url.href);
  }
}
