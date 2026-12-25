/**
 * T062/T063 (User Story 6): the web half of "Sign in with Google". Unit tests run it directly
 * (`google-sign-in.test.mjs`); its only import is the shared contracts package (built `dist`).
 *
 * The browser goes to the gateway's `/api/auth/google/start`; after Google, user-svc sends it to
 * `GOOGLE_CALLBACK_PAGE?result=…` (session already in the `el_rt` cookie, never a token in the URL)
 * or `?error=…` — the values are defined once in `@echo-lingo/contracts` (T074).
 */
import { GoogleSignInResult } from '@echo-lingo/contracts';
import type { GoogleSignInError } from '@echo-lingo/contracts';

/** A path of this site only: `/x`, not `//host` or `/\host` (open redirect). */
function isLocalPath(value: string | null | undefined): value is string {
  return !!value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\');
}

/** Where the Google button sends the browser; `returnTo` travels in the signed `el_oidc` cookie. */
export function googleStartUrl(apiUrl: string, returnTo: string | null | undefined): string {
  const url = new URL('/api/auth/google/start', apiUrl);
  if (isLocalPath(returnTo)) url.searchParams.set('returnTo', returnTo);
  return url.href;
}

/** Vietnamese wording for every `error` code of the callback (and the gateway's rate limit). */
const ERROR_MESSAGES: Record<
  Exclude<GoogleSignInError, 'INTERNAL_ERROR'> | 'RATE_LIMITED',
  string
> = {
  CANCELLED: 'Bạn đã huỷ đăng nhập bằng Google.',
  OIDC_STATE_INVALID: 'Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.',
  GOOGLE_EMAIL_UNVERIFIED:
    'Email của tài khoản Google này chưa được Google xác minh, nên chưa dùng để đăng nhập được.',
  GOOGLE_IDENTITY_CONFLICT:
    'Email này đã được liên kết với một tài khoản Google khác. Hãy đăng nhập bằng tài khoản Google đó hoặc bằng mật khẩu.',
  GOOGLE_UNAVAILABLE: 'Hiện chưa kết nối được tới Google. Vui lòng thử lại sau ít phút.',
  RATE_LIMITED: 'Bạn thử quá nhiều lần. Vui lòng đợi một phút rồi thử lại.',
};
const FALLBACK_MESSAGE = 'Đăng nhập bằng Google chưa thành công. Vui lòng thử lại.';

/** Vietnamese wording for the `error` codes of the callback (and anything unexpected). */
export function googleErrorMessage(code: string | null | undefined): string {
  return code && Object.hasOwn(ERROR_MESSAGES, code)
    ? ERROR_MESSAGES[code as keyof typeof ERROR_MESSAGES]
    : FALLBACK_MESSAGE;
}

export type GoogleCallback =
  | { kind: 'error'; message: string }
  | { kind: 'result'; result: GoogleSignInResult; returnTo: string | null };

/** Reads the query of `/auth/callback`; anything unknown counts as an error. */
export function parseGoogleCallback(params: URLSearchParams): GoogleCallback {
  const error = params.get('error');
  const result = GoogleSignInResult.safeParse(params.get('result'));
  if (error || !result.success) {
    return { kind: 'error', message: googleErrorMessage(error) };
  }
  const returnTo = params.get('returnTo');
  return {
    kind: 'result',
    result: result.data,
    returnTo: isLocalPath(returnTo) ? returnTo : null,
  };
}
