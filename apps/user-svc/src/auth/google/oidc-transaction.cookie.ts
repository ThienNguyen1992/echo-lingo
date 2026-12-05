import { createHmac, timingSafeEqual } from 'node:crypto';

import { AUTH_ERROR_CODES, OIDC_COOKIE } from '@echo-lingo/contracts';
import type { CookieOptions, Response } from 'express';
import { z } from 'zod';

import { ExternalSignInError } from './external-identity-provider';

/** data-model.md OidcTransaction: lives 10 minutes. */
export const OIDC_TRANSACTION_TTL_SECONDS = 10 * 60;

/**
 * Only a path inside the web app: starts with one `/`, no `//` or `/\` (protocol-relative URLs
 * that browsers send to another site), no control characters. Anything else → `undefined`.
 */
export function relativeReturnTo(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 512) return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return undefined;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return undefined;
  return value;
}

const OidcTransaction = z.object({
  state: z.string().min(16),
  nonce: z.string().min(16),
  codeVerifier: z.string().min(43).max(128),
  returnTo: z
    .string()
    .refine((v) => relativeReturnTo(v) === v)
    .optional(),
  /** Unix seconds. */
  exp: z.int().positive(),
});
export type OidcTransaction = z.infer<typeof OidcTransaction>;

const stateInvalid = (message: string) =>
  new ExternalSignInError(AUTH_ERROR_CODES.OIDC_STATE_INVALID, message);

function mac(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest();
}

/** `base64url(JSON).base64url(HMAC-SHA256)`; the browser can read it but not change it. */
export function sealOidcTransaction(transaction: OidcTransaction, secret: string): string {
  const payload = Buffer.from(JSON.stringify(OidcTransaction.parse(transaction))).toString(
    'base64url',
  );
  return `${payload}.${mac(payload, secret).toString('base64url')}`;
}

/**
 * The transaction of a callback, if the cookie is intact, not expired and made for this `state`.
 * Throws OIDC_STATE_INVALID otherwise (missing, tampered, expired, other attempt).
 */
export function openOidcTransaction(
  cookie: string | undefined,
  state: unknown,
  secret: string,
  now: Date = new Date(),
): OidcTransaction {
  const transaction = verifiedPayload(cookie, secret);
  if (transaction.exp * 1000 <= now.getTime()) throw stateInvalid('The sign-in took too long');
  if (typeof state !== 'string' || !safeEqual(state, transaction.state)) {
    throw stateInvalid('The answer does not belong to this sign-in');
  }
  return transaction;
}

/** The transaction inside a cookie whose HMAC is right; throws OIDC_STATE_INVALID otherwise. */
function verifiedPayload(cookie: string | undefined, secret: string): OidcTransaction {
  const [payload, signature, extra] = (cookie ?? '').split('.');
  if (!payload || !signature || extra !== undefined) throw stateInvalid('No sign-in in progress');
  const expected = mac(payload, secret);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw stateInvalid('The sign-in cookie was changed');
  }
  const parsed = OidcTransaction.safeParse(parseJson(payload));
  if (!parsed.success) throw stateInvalid('The sign-in cookie is not readable');
  return parsed.data;
}

function parseJson(payload: string): unknown {
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** contracts/auth-api.md "Cookies": `el_oidc` is only sent to the Google routes of the gateway. */
export function oidcCookieOptions(webOrigin: string): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: OIDC_TRANSACTION_TTL_SECONDS * 1000,
    secure: webOrigin.startsWith('https:'),
  };
}

export function setOidcCookie(res: Response, value: string, webOrigin: string): void {
  res.cookie(OIDC_COOKIE, value, oidcCookieOptions(webOrigin));
}

export function clearOidcCookie(res: Response, webOrigin: string): void {
  const { httpOnly, sameSite, path, secure } = oidcCookieOptions(webOrigin);
  res.clearCookie(OIDC_COOKIE, { httpOnly, sameSite, path, secure });
}
