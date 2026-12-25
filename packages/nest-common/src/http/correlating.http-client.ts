import { REQUEST_ID_HEADER } from '@echo-lingo/contracts';

import type { HttpClient, HttpRequest } from './http-client';

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): forwards the current
 * request id (from the CLS context) as `x-request-id`, so the callee logs the same id (US3).
 */
export class CorrelatingHttpClient implements HttpClient {
  constructor(
    private readonly inner: HttpClient,
    private readonly currentRequestId: () => string | undefined,
  ) {}

  send(request: HttpRequest): Promise<Response> {
    const id = this.currentRequestId();
    if (!id) return this.inner.send(request);
    return this.inner.send({
      ...request,
      headers: { ...request.headers, [REQUEST_ID_HEADER]: id },
    });
  }
}
