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

  async function onSignOut() {
    setBusy(true);
    await signOut();
    router.push('/login');
    setBusy(false);
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="font-medium" title={user.email}>
        {user.profile.displayName}
      </span>
      <button
        type="button"
        onClick={() => void onSignOut()}
        disabled={busy}
        className="flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-accent disabled:opacity-60"
      >
        <LogOut aria-hidden className="size-4" />
        {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
      </button>
    </div>
  );
}
