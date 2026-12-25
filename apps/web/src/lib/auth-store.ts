import { AuthResponse, REQUEST_ID_HEADER } from '@echo-lingo/contracts';
import type { Me } from '@echo-lingo/contracts';

import { writeSessionHint } from '@/lib/route-guard';

/**
 * T030: the signed-in learner, outside React so the API client can use it too (Observer: React
 * subscribes through useSyncExternalStore). The access token lives in memory only, never in
 * localStorage (XSS, research R3); after a reload `refreshSession()` gets a new one from the
 * httpOnly `el_rt` cookie.
 */
export type AuthStatus = 'unknown' | 'signedIn' | 'signedOut';

export interface AuthSnapshot {
  status: AuthStatus;
  accessToken: string | null;
  user: Me | null;
}

// Validated when the app is built (env.config.ts via next.config.ts), so it is always set.
const API_URL = process.env.NEXT_PUBLIC_API_URL as string;
const SIGNED_OUT: AuthSnapshot = { status: 'signedOut', accessToken: null, user: null };
/** Before the first refresh: the server render and the first client render agree on it. */
export const INITIAL_AUTH: AuthSnapshot = { status: 'unknown', accessToken: null, user: null };

let snapshot: AuthSnapshot = INITIAL_AUTH;
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function set(next: AuthSnapshot): void {
  // The hint cookie lets proxy.ts redirect visitors early (route-guard.ts).
  if (next.status !== snapshot.status && next.status !== 'unknown') {
    writeSessionHint(next.status === 'signedIn');
  }
  snapshot = next;
  for (const listener of listeners) listener();
}

export const authStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot: (): AuthSnapshot => snapshot,
};

/** After register, login or refresh. */
export function signedIn(response: AuthResponse): void {
  set({ status: 'signedIn', accessToken: response.accessToken, user: response.user });
}

/**
 * After a profile change: the server may send a new access token (`x-access-token`, onboarding
 * completed) and/or the updated learner. Ignored when nobody is signed in any more.
 */
export function sessionUpdated(changes: { accessToken?: string; user?: Me }): void {
  if (snapshot.status !== 'signedIn') return;
  set({ ...snapshot, ...changes });
}

/**
 * Silent refresh: one request at a time (a second call joins the first), because presenting the
 * same refresh token twice counts as reuse and signs the learner out everywhere.
 * Resolves `true` when a session exists.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await postAuth('/api/auth/refresh');
      const body = res.ok ? AuthResponse.safeParse(await res.json()) : null;
      if (body?.success) {
        signedIn(body.data);
        return true;
      }
      set(SIGNED_OUT);
      return false;
    } catch {
      // Gateway unreachable: treat as signed out; the next action can retry.
      set(SIGNED_OUT);
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * After the account was deleted: the server already ended every session and cleared the cookie,
 * so there is nothing to sign out of; only the local state is cleared.
 */
export function accountDeleted(): void {
  set(SIGNED_OUT);
}

/** Ends this device's session; the local state is cleared even if the call fails. */
export async function signOut(): Promise<void> {
  try {
    await postAuth('/api/auth/logout');
  } catch {
    // Offline: the cookie expires on its own; nothing else to do.
  } finally {
    set(SIGNED_OUT);
  }
}

/** The cookie routes: the browser adds `el_rt` and `Origin` (checked by user-svc). */
function postAuth(path: string): Promise<Response> {
  return fetch(new URL(path, API_URL), {
    method: 'POST',
    credentials: 'include',
    headers: { [REQUEST_ID_HEADER]: crypto.randomUUID(), accept: 'application/json' },
  });
}
