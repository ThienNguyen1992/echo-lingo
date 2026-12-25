'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { authStore, INITIAL_AUTH, refreshSession, signedIn, signOut } from '@/lib/auth-store';
import type { AuthSnapshot } from '@/lib/auth-store';

/** Restores the session from the `el_rt` cookie once, when the app starts (reloads too). */
export function AuthProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (authStore.getSnapshot().status === 'unknown') void refreshSession();
  }, []);
  return children;
}

export interface AuthState extends AuthSnapshot {
  signedIn: typeof signedIn;
  signOut: typeof signOut;
}

/** The signed-in learner for client components (re-renders when it changes). */
export function useAuth(): AuthState {
  const snapshot = useSyncExternalStore(
    authStore.subscribe,
    authStore.getSnapshot,
    () => INITIAL_AUTH,
  );
  return { ...snapshot, signedIn, signOut };
}
