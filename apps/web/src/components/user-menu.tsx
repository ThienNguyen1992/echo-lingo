'use client';

import type { Me } from '@echo-lingo/contracts';
import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';

/** T032: the learner's name in the header and a sign-out button. */
export function UserMenu({ user }: { user: Me }) {
  const router = useRouter();
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const initial = user.profile.displayName.trim().charAt(0).toUpperCase() || '?';

  async function onSignOut() {
    setBusy(true);
    await signOut();
    router.push('/login');
    setBusy(false);
  }

  return (
    <div className="flex items-center gap-2 text-sm sm:gap-3">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-ink"
      >
        {initial}
      </span>
      <span className="hidden max-w-40 truncate font-medium sm:inline" title={user.email}>
        {user.profile.displayName}
      </span>
      <button
        type="button"
        onClick={() => void onSignOut()}
        disabled={busy}
        className="flex h-10 items-center gap-1.5 rounded-lg border bg-card px-3 font-medium transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-60"
      >
        <LogOut aria-hidden className="size-4" />
        <span className="max-sm:sr-only">{busy ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
      </button>
    </div>
  );
}
