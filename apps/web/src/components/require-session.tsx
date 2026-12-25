'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ReactNode } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';
import { loginRedirectPath, onboardingRedirect } from '@/lib/route-guard';

/**
 * T040, client side: learner screens render only once the session is restored. If it cannot be
 * (stale hint cookie, signed out in another tab) the visitor goes to /login and comes back after.
 * T045: a learner who has not chosen a level and goals yet is kept on /onboarding.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const redirect =
    status === 'signedIn' && user
      ? onboardingRedirect(pathname, user.profile.onboardingCompleted)
      : null;

  useEffect(() => {
    if (status === 'signedOut') router.replace(loginRedirectPath(pathname, location.search));
    else if (redirect) router.replace(redirect);
  }, [status, redirect, router, pathname]);

  if (status !== 'signedIn' || redirect) {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Đang kiểm tra đăng nhập…
      </p>
    );
  }
  return children;
}
