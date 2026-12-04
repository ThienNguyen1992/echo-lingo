import { HttpTimeoutError, IDEMPOTENT_METHODS } from './http-client';
import type { HttpClient, HttpRequest } from './http-client';

export interface RetryOptions {
  /** Extra attempts after the first one (research R7: 2). */
  retries?: number;
  /** Wait before retry n (exponential backoff: 200 ms, 400 ms). */
  delaysMs?: number[];
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** fetch reports refused/unresolvable/reset connections as a TypeError("fetch failed"). */
function isNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError || /^E[A-Z]+$/.test(String((error as { code?: unknown })?.code))
  );
}

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): bounded retries for
 * idempotent calls on network errors and 502/503/504. Timeouts are not retried, so a slow
 * dependency costs at most one deadline.
 */
export class RetryingHttpClient implements HttpClient {
  private readonly retries: number;
  private readonly delaysMs: number[];

  constructor(
    private readonly inner: HttpClient,
    { retries = 2, delaysMs = [200, 400] }: RetryOptions = {},
  ) {
    this.retries = retries;
    this.delaysMs = delaysMs;
  }

  private canRetry(request: HttpRequest): boolean {
    return (
      request.retry !== false && (request.idempotent ?? IDEMPOTENT_METHODS.has(request.method))
    );
  }

  private delayBefore(attempt: number): number {
    return this.delaysMs[attempt - 1] ?? this.delaysMs.at(-1) ?? 0;
  }

  /** One attempt: the response to return, or `undefined` when it is worth trying again. */
  private async attempt(request: HttpRequest, last: boolean): Promise<Response | undefined> {
    try {
      const response = await this.inner.send(request);
      if (last || !RETRYABLE_STATUS.has(response.status)) return response;
      await response.body?.cancel();
      return undefined;
    } catch (error) {
      if (last || !isRetryableError(error)) throw error;
      return undefined;
    }
  }

  async send(request: HttpRequest): Promise<Response> {
    const maxAttempts = this.canRetry(request) ? this.retries + 1 : 1;
    for (let attempt = 1; ; attempt++) {
      const response = await this.attempt(request, attempt >= maxAttempts);
      if (response) return response;
      await sleep(this.delayBefore(attempt));
    }
  }
}

function isRetryableError(error: unknown): boolean {
  return !(error instanceof HttpTimeoutError) && isNetworkError(error);
}
