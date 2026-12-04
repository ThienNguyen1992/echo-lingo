'use client';

import type { AuthResponse, Me } from '@echo-lingo/contracts';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

interface AuthState {
  /** Short-lived access token, kept in memory only (never in localStorage: XSS, research R2). */
  accessToken: string | null;
  user: Me | null;
  signedIn: (response: AuthResponse) => void;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * The signed-in learner for every client component. After a reload the memory is empty; User
 * Story 2 restores the session from the `el_rt` cookie.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthResponse | null>(null);
  const signedIn = useCallback((response: AuthResponse) => setSession(response), []);
  const value = useMemo(
    () => ({
      accessToken: session?.accessToken ?? null,
      user: session?.user ?? null,
      signedIn,
    }),
    [session, signedIn],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (!state) throw new Error('useAuth must be used inside <AuthProvider>');
  return state;
}
