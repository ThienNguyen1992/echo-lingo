'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ReactNode } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';
import { loginRedirectPath } from '@/lib/route-guard';

/**
 * T040, client side: learner screens render only once the session is restored. If it cannot be
 * (stale hint cookie, signed out in another tab) the visitor goes to /login and comes back after.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'signedOut') router.replace(loginRedirectPath(pathname, location.search));
  }, [status, router, pathname]);

  if (status !== 'signedIn') {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Đang kiểm tra đăng nhập…
      </p>
    );
  }
  return children;
}
