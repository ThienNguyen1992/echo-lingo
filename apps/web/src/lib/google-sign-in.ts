/**
 * T062/T063 (User Story 6): the web half of "Sign in with Google". Kept free of imports so unit
 * tests run it directly (`google-sign-in.test.mjs`).
 *
 * The browser goes to the gateway's `/api/auth/google/start`; after Google, user-svc sends it to
 * `/auth/callback?result=…` (session already in the `el_rt` cookie, never a token in the URL) or
 * `/auth/callback?error=…` (contracts/auth-api.md).
 */

export const GOOGLE_RESULTS = ['signed_in', 'created', 'linked'] as const;
export type GoogleResult = (typeof GOOGLE_RESULTS)[number];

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

/** Vietnamese wording for the `error` codes of the callback (and anything unexpected). */
export function googleErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'CANCELLED':
      return 'Bạn đã huỷ đăng nhập bằng Google.';
    case 'OIDC_STATE_INVALID':
      return 'Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.';
    case 'GOOGLE_EMAIL_UNVERIFIED':
      return 'Email của tài khoản Google này chưa được Google xác minh, nên chưa dùng để đăng nhập được.';
    case 'GOOGLE_IDENTITY_CONFLICT':
      return 'Email này đã được liên kết với một tài khoản Google khác. Hãy đăng nhập bằng tài khoản Google đó hoặc bằng mật khẩu.';
    case 'GOOGLE_UNAVAILABLE':
      return 'Hiện chưa kết nối được tới Google. Vui lòng thử lại sau ít phút.';
    case 'RATE_LIMITED':
      return 'Bạn thử quá nhiều lần. Vui lòng đợi một phút rồi thử lại.';
    default:
      return 'Đăng nhập bằng Google chưa thành công. Vui lòng thử lại.';
  }
}

export type GoogleCallback =
  | { kind: 'error'; message: string }
  | { kind: 'result'; result: GoogleResult; returnTo: string | null };

/** Reads the query of `/auth/callback`; anything unknown counts as an error. */
export function parseGoogleCallback(params: URLSearchParams): GoogleCallback {
  const error = params.get('error');
  const result = params.get('result');
  if (error || !GOOGLE_RESULTS.includes(result as GoogleResult)) {
    return { kind: 'error', message: googleErrorMessage(error) };
  }
  const returnTo = params.get('returnTo');
  return {
    kind: 'result',
    result: result as GoogleResult,
    returnTo: isLocalPath(returnTo) ? returnTo : null,
  };
}
