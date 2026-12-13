'use client';

import Link from 'next/link';

import { UserMenu } from '@/components/user-menu';
import { useAuth } from '@/lib/auth/auth-provider';

/** Header: sign-in links for visitors, the user menu once signed in. */
export function AccountNav() {
  const { status, user } = useAuth();
  // While the session is being restored, show nothing rather than flashing "Đăng nhập".
  if (status === 'unknown') return <div aria-hidden className="h-10" />;
  if (status === 'signedIn' && user) return <UserMenu user={user} />;
  return (
    <nav aria-label="Tài khoản" className="flex items-center gap-1 text-sm sm:gap-2">
      <Link
        href="/register"
        className="hidden h-10 items-center whitespace-nowrap rounded-lg px-3 font-medium hover:bg-accent hover:text-accent-foreground sm:flex"
      >
        Đăng ký
      </Link>
      <Link
        href="/login"
        className="flex h-10 items-center whitespace-nowrap rounded-lg bg-primary px-4 font-semibold text-primary-foreground shadow-sm hover:brightness-95"
      >
        Đăng nhập
      </Link>
    </nav>
  );
}
