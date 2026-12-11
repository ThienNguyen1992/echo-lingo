import { REQUEST_ID_HEADER } from '@echo-lingo/contracts';

import { API_URL } from '@/lib/api-client';
import { authStore, refreshSession } from '@/lib/auth-store';

/**
 * `fetch` of a gateway path as the signed-in learner, for answers that are not JSON (a stream, a
 * sound). Refreshes the session once when the access token is missing or refused (401).
 */
export async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const call = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${authStore.getSnapshot().accessToken ?? ''}`,
        [REQUEST_ID_HEADER]: crypto.randomUUID(),
      },
    });
  if (!authStore.getSnapshot().accessToken) await refreshSession();
  const first = await call();
  if (first.status !== 401 || !(await refreshSession())) return first;
  return call();
}
