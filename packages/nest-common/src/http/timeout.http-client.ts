import { HttpTimeoutError } from './http-client';
import type { HttpClient, HttpRequest } from './http-client';

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): adds a per-call
 * deadline to any HttpClient without changing it. The deadline also covers reading the body.
 */
export class TimeoutHttpClient implements HttpClient {
  constructor(
    private readonly inner: HttpClient,
    private readonly timeoutMs = 5000,
  ) {}

  async send(request: HttpRequest): Promise<Response> {
    const timeoutMs = request.timeoutMs ?? this.timeoutMs;
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, deadline]) : deadline;
    try {
      return await this.inner.send({ ...request, signal });
    } catch (error) {
      if (deadline.aborted) throw new HttpTimeoutError(timeoutMs);
      throw error;
    }
  }
}
