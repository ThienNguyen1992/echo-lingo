import { ACCESS_TOKEN_HEADER, ErrorResponse, REQUEST_ID_HEADER } from '@echo-lingo/contracts';
import type { ZodType } from 'zod';

import { authStore, refreshSession, sessionUpdated } from '@/lib/auth-store';

/** Gateway base URL; the browser only ever talks to the api-gateway (FR-003). */
// Validated when the app is built (env.config.ts via next.config.ts), so it is always set.
export const API_URL = process.env.NEXT_PUBLIC_API_URL as string;

/** A failed call: `status` 0 means the gateway could not be reached at all. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: ErrorResponse,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * GET a gateway path and validate the JSON with the shared contract schema. Every call carries a
 * fresh `x-request-id` so it can be traced in the logs (US3); non-2xx bodies are parsed as the
 * uniform ErrorResponse when possible.
 */
export function apiGet<T>(path: string, schema: ZodType<T>, signal?: AbortSignal): Promise<T> {
  return apiRequest(path, schema, { signal });
}

/**
 * POST JSON to a gateway path. `credentials: 'include'` so the browser stores the `el_rt`
 * refresh cookie the gateway forwards from user-svc (feature 002).
 */
export function apiPost<T>(path: string, body: unknown, schema: ZodType<T>): Promise<T> {
  return apiRequest(path, schema, {
    method: 'POST',
    body: JSON.stringify(body),
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * T031: a call that needs the signed-in learner. Sends `Authorization: Bearer <access token>`;
 * when the gateway answers 401 (token expired after 15 minutes), refreshes the session once and
 * retries. A second 401 means the session is gone: the store switches to signed out.
 */
export async function apiAuthed<T>(
  path: string,
  schema: ZodType<T>,
  init: RequestInit = {},
): Promise<T> {
  if (!authStore.getSnapshot().accessToken) await refreshSession();
  try {
    return await apiRequest(path, schema, withBearer(init));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    if (!(await refreshSession())) throw error;
    return apiRequest(path, schema, withBearer(init));
  }
}

/** PATCH JSON as the signed-in learner (e.g. `/api/users/me`). */
export function apiPatch<T>(path: string, body: unknown, schema: ZodType<T>): Promise<T> {
  return apiAuthed(path, schema, {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

function withBearer(init: RequestInit): RequestInit {
  const token = authStore.getSnapshot().accessToken;
  return {
    ...init,
    headers: {
      ...(init.headers as Record<string, string> | undefined),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  };
}

async function apiRequest<T>(path: string, schema: ZodType<T>, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(new URL(path, API_URL), {
      ...init,
      headers: {
        [REQUEST_ID_HEADER]: crypto.randomUUID(),
        accept: 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new ApiError('Không kết nối được tới máy chủ', 0);
  }
  const json: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const error = ErrorResponse.safeParse(json);
    throw new ApiError(
      error.success ? error.data.message : `HTTP ${res.status}`,
      res.status,
      error.success ? error.data : undefined,
    );
  }
  // A re-issued token (onboarding completed) replaces the one in memory for the next calls.
  const renewed = res.headers.get(ACCESS_TOKEN_HEADER);
  if (renewed) sessionUpdated({ accessToken: renewed });
  return schema.parse(json);
}
