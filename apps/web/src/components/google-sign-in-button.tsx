'use client';

import { useEffect, useState } from 'react';

import { API_URL } from '@/lib/api-client';
import { googleStartUrl } from '@/lib/google-sign-in';

const LABELS = {
  signin: 'Đăng nhập bằng Google',
  signup: 'Đăng ký bằng Google',
} as const;

/**
 * T062 (FR-021): "Sign in with Google", drawn as Google's branding guidelines ask — the standard
 * four-colour "G" on a white button with a grey outline, the approved wording, nothing restyled.
 * A plain link to the gateway (a full-page navigation, no script needed); the `returnTo` of the
 * current page goes along so the learner lands where they wanted.
 */
export function GoogleSignInButton({ mode }: { mode: keyof typeof LABELS }) {
  const [href, setHref] = useState(() => googleStartUrl(API_URL, null));
  useEffect(() => {
    // Read after hydration: useSearchParams would need a Suspense boundary on these pages.
    setHref(googleStartUrl(API_URL, new URLSearchParams(location.search).get('returnTo')));
  }, []);

  return (
    <a
      href={href}
      className="flex h-10 items-center justify-center gap-3 rounded-md border border-[#747775] bg-white px-3 text-sm font-medium text-[#1f1f1f] hover:bg-[#f8f9fa] focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <GoogleLogo />
      <span>{LABELS[mode]}</span>
    </a>
  );
}

/** The Google "G" mark (unchanged colours and shape). */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="size-[18px] shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/** "hoặc" between the Google button and the email form. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
      <span className="h-px flex-1 bg-border" />
      hoặc
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
