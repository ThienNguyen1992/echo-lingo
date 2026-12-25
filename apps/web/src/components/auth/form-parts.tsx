'use client';

import { AuthResponse } from '@echo-lingo/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { apiPost } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { authErrorMessage } from '@/lib/auth/messages';
import { afterSignInPath } from '@/lib/route-guard';

/**
 * Sends an auth form to the gateway; on success keeps the session and opens the screen the
 * visitor wanted (`?returnTo=`, T040) or the dashboard — onboarding first for a new learner
 * (T045) — otherwise returns a Vietnamese message.
 */
export function useAuthSubmit(path: '/api/auth/register' | '/api/auth/login') {
  const router = useRouter();
  const { signedIn } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  async function submit(body: object): Promise<void> {
    setServerError(null);
    try {
      const response = await apiPost(path, body, AuthResponse);
      signedIn(response);
      // Read at submit time: useSearchParams would need a Suspense boundary on these pages.
      const returnTo = new URLSearchParams(location.search).get('returnTo');
      router.push(afterSignInPath(response.user.profile.onboardingCompleted, returnTo));
    } catch (error) {
      setServerError(authErrorMessage(error));
    }
  }

  return { serverError, submit };
}

export function ServerError({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      {children}
    </p>
  );
}

export function SubmitButton({
  busy,
  label,
  busyLabel,
}: {
  busy: boolean;
  label: string;
  busyLabel: string;
}) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="h-11 rounded-lg bg-primary text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-60"
    >
      {busy ? busyLabel : label}
    </button>
  );
}
