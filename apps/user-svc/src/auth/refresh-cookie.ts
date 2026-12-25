import { REFRESH_COOKIE, REFRESH_TOKEN_TTL_SECONDS } from '@echo-lingo/contracts';
import type { CookieOptions, Response } from 'express';

/**
 * `el_rt` attributes from contracts/auth-api.md "Cookies". The browser sees the gateway path, so
 * the cookie is scoped to `/api/auth`; `Secure` only when the web client is served over HTTPS
 * (plain http://localhost would drop a Secure cookie).
 */
export function refreshCookieOptions(webOrigin: string): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
    secure: webOrigin.startsWith('https:'),
  };
}

export function setRefreshCookie(res: Response, token: string, webOrigin: string): void {
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions(webOrigin));
}

/** Same name, path and flags as when it was set, or the browser keeps the old cookie. */
export function clearRefreshCookie(res: Response, webOrigin: string): void {
  const { httpOnly, sameSite, path, secure } = refreshCookieOptions(webOrigin);
  res.clearCookie(REFRESH_COOKIE, { httpOnly, sameSite, path, secure });
}
