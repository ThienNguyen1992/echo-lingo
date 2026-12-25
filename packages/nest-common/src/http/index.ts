import { CorrelatingHttpClient } from './correlating.http-client';
import { FetchHttpClient } from './http-client';
import type { HttpClient } from './http-client';
import { RetryingHttpClient } from './retrying.http-client';
import type { RetryOptions } from './retrying.http-client';
import { TimeoutHttpClient } from './timeout.http-client';

export * from './correlating.http-client';
export * from './http-client';
export * from './retrying.http-client';
export * from './timeout.http-client';

export interface HttpClientOptions extends RetryOptions {
  /** Per-attempt deadline (research R7: 5 s). */
  timeoutMs?: number;
}

/** fetch → timeout per attempt → bounded retries → `x-request-id` (outermost, set once). */
export function createHttpClient(
  currentRequestId: () => string | undefined,
  { timeoutMs = 5000, ...retry }: HttpClientOptions = {},
): HttpClient {
  return new CorrelatingHttpClient(
    new RetryingHttpClient(new TimeoutHttpClient(new FetchHttpClient(), timeoutMs), retry),
    currentRequestId,
  );
}
