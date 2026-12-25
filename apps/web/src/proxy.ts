import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { isProtectedPath, loginRedirectPath, SESSION_HINT_COOKIE } from '@/lib/route-guard';

/**
 * T040 (Next.js 16 renamed `middleware.ts` to `proxy.ts`): a visitor without the session hint
 * who opens a learner screen goes straight to /login, before any page is rendered. An optimistic
 * check only — the data itself is protected by the gateway (401 without a valid access token).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isProtectedPath(pathname) && !request.cookies.has(SESSION_HINT_COOKIE)) {
    return NextResponse.redirect(new URL(loginRedirectPath(pathname, search), request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    {
      // Must be literals (read at build time); keep in sync with PROTECTED_PREFIXES.
      source:
        '/:section(dashboard|talk|topics|pronunciation|review|weaknesses|history|settings|onboarding)/:path*',
      // Link prefetches are skipped: a redirect cached while signed out would be replayed after
      // signing in. A prefetched learner screen holds no data; RequireSession guards it.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
