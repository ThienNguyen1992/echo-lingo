import type { HttpClient } from '@echo-lingo/nest-common';

import { ImageQuotaExhausted, ImageUnavailable } from './image-searcher';

export interface ProviderCall {
  url: URL;
  /** The `Authorization` header: it holds the key, so it is never logged or put in an error. */
  authorization: string;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Statuses that mean the service's allowance is used up (a fault of nobody). */
  quotaStatuses: readonly number[];
}

/**
 * One GET to a photo service, shared by both adapters: no retry (a repeated call would spend the
 * allowance again), the key only in the header, and every failure turned into one of the two
 * errors the chain understands. The error texts name the situation, never the address or the key.
 */
export async function getFromProvider<T>(http: HttpClient, call: ProviderCall): Promise<T> {
  let response: Response;
  try {
    response = await http.send({
      method: 'GET',
      url: call.url,
      headers: { authorization: call.authorization, accept: 'application/json' },
      signal: call.signal,
      timeoutMs: call.timeoutMs,
      retry: false,
    });
  } catch {
    throw new ImageUnavailable('the photo service did not answer');
  }
  if (response.ok) {
    try {
      return (await response.json()) as T;
    } catch {
      throw new ImageUnavailable('the photo service sent an unreadable answer');
    }
  }
  if (call.quotaStatuses.includes(response.status)) throw new ImageQuotaExhausted();
  throw new ImageUnavailable(`the photo service answered ${response.status}`);
}

/** The text of a field when it is a string, else an empty string. */
export function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The whole number of a field when it is one, else 0. */
export function whole(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) ? value : 0;
}
