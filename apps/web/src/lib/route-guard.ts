/**
 * T040: which screens need a signed-in learner, and where visitors go instead. Kept free of
 * React and Next imports so `proxy.ts`, client components and unit tests share it.
 *
 * The session itself lives in the gateway's httpOnly `el_rt` cookie (path /api/auth), which the
 * web server never sees. So the web app keeps a separate, non-secret hint cookie, `el_session=1`,
 * written when the learner signs in and removed on sign-out. `proxy.ts` uses it for an early
 * redirect; the real check is the access token on every API call, and `RequireSession` sends the
 * visitor to /login if the hint turns out to be stale.
 */

export const SESSION_HINT_COOKIE = 'el_session';
/** Same lifetime as the refresh token (7 days). */
const SESSION_HINT_MAX_AGE = 7 * 24 * 60 * 60;

export const LOGIN_PATH = '/login';
export const ONBOARDING_PATH = '/onboarding';
export const DEFAULT_AFTER_LOGIN = '/dashboard';

/** Screens of a signed-in learner (SD-25). `/`, /login, /register and /status stay public. */
export const PROTECTED_PREFIXES: readonly string[] = [
  '/dashboard',
  '/talk',
  '/topics',
  '/pronunciation',
  '/review',
  '/weaknesses',
  '/history',
  '/settings',
  '/onboarding',
];

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** `/login?returnTo=…` for a visitor who opened `pathname` (+ `search`). */
export function loginRedirectPath(pathname: string, search = ''): string {
  return `${LOGIN_PATH}?${new URLSearchParams({ returnTo: `${pathname}${search}` })}`;
}

/**
 * Where to go after signing in: `returnTo` when it is a path of this site, else the dashboard.
 * Never an absolute or protocol-relative URL (open redirect).
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value?.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return DEFAULT_AFTER_LOGIN;
  }
  return value;
}

/**
 * T045 (research R6): where a signed-in learner must be instead of `pathname`, or null to stay.
 * Not onboarded yet → /onboarding, from every learner screen; onboarded → no way back into it.
 * A UX rule only: the API does not block calls on `onb`.
 */
export function onboardingRedirect(pathname: string, onboardingCompleted: boolean): string | null {
  const onOnboarding = pathname === ONBOARDING_PATH || pathname.startsWith(`${ONBOARDING_PATH}/`);
  if (!onboardingCompleted) return onOnboarding ? null : ONBOARDING_PATH;
  return onOnboarding ? DEFAULT_AFTER_LOGIN : null;
}

/** After register/login: onboarding first for a new learner, else the page they wanted. */
export function afterSignInPath(onboardingCompleted: boolean, returnTo: string | null): string {
  return onboardingCompleted ? safeReturnTo(returnTo) : ONBOARDING_PATH;
}

/** The `document.cookie` assignment that writes or removes the hint. */
export function sessionHintCookie(signedIn: boolean, secure: boolean): string {
  const attributes = ['Path=/', 'SameSite=Lax', ...(secure ? ['Secure'] : [])];
  return signedIn
    ? [`${SESSION_HINT_COOKIE}=1`, `Max-Age=${SESSION_HINT_MAX_AGE}`, ...attributes].join('; ')
    : [`${SESSION_HINT_COOKIE}=`, 'Max-Age=0', ...attributes].join('; ');
}

/** Browser only; a no-op on the server. */
export function writeSessionHint(signedIn: boolean): void {
  if (typeof document === 'undefined') return;
  document.cookie = sessionHintCookie(signedIn, location.protocol === 'https:');
}
