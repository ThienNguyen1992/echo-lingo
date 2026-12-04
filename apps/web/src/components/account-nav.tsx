'use client';

import Link from 'next/link';

import { useAuth } from '@/lib/auth/auth-provider';
import { ACCOUNT_ITEMS } from '@/lib/navigation';

/** Header: sign-in links for visitors, the learner's name once signed in. */
export function AccountNav() {
  const { user } = useAuth();
  return (
    <nav aria-label="Tài khoản" className="flex gap-4 text-sm">
      {user ? (
        <span className="font-medium">{user.profile.displayName}</span>
      ) : (
        ACCOUNT_ITEMS.map((item) => (
          <Link key={item.href} href={item.href} className="hover:underline">
            {item.label}
          </Link>
        ))
      )}
    </nav>
  );
}
