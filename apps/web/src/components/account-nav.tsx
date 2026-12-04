'use client';

import Link from 'next/link';

import { UserMenu } from '@/components/user-menu';
import { useAuth } from '@/lib/auth/auth-provider';
import { ACCOUNT_ITEMS } from '@/lib/navigation';

/** Header: sign-in links for visitors, the user menu once signed in. */
export function AccountNav() {
  const { status, user } = useAuth();
  // While the session is being restored, show nothing rather than flashing "Đăng nhập".
  if (status === 'unknown') return <div aria-hidden className="h-8" />;
  if (status === 'signedIn' && user) return <UserMenu user={user} />;
  return (
    <nav aria-label="Tài khoản" className="flex gap-4 text-sm">
      {ACCOUNT_ITEMS.map((item) => (
        <Link key={item.href} href={item.href} className="hover:underline">
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
