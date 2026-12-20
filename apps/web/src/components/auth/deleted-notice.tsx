'use client';

import { useEffect } from 'react';

import { DELETE_ACCOUNT_COPY } from '@/lib/account/deletion';
import { accountDeleted } from '@/lib/auth-store';

/**
 * Feature 015: shown on the login page right after the learner deleted their account. Mounting it
 * also clears the local session (the server already ended every session), so the learner is
 * signed out on this device and the hint cookie is removed.
 */
export function DeletedNotice() {
  useEffect(() => {
    accountDeleted();
  }, []);
  return (
    <p
      role="status"
      className="rounded-lg border bg-muted/60 px-3 py-2 text-sm text-muted-foreground"
    >
      {DELETE_ACCOUNT_COPY.deletedNotice}
    </p>
  );
}
