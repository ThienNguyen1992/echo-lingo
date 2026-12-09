/** Methods that are safe to repeat (research R7): retried unless a call opts out. */
export const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']);

export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';

export interface HttpRequest {
  method: HttpMethod;
  url: string | URL;
  headers?: Record<string, string>;
  /** Text, or raw bytes / form data for uploads (feature 004 sends audio to speech-svc). */
  body?: string | Uint8Array | FormData;
  signal?: AbortSignal;
  /** Mark a POST/PATCH as safe to repeat (e.g. it carries an idempotency key). */
  idempotent?: boolean;
  /** Deadline of this call in ms, instead of the client's default (e.g. speech recognition). */
  timeoutMs?: number;
  /** `false` disables retries for this call (e.g. health checks with their own time budget). */
  retry?: boolean;
}

/**
 * Outbound HTTP for service-to-service calls (constitution Principle III, DIP): code depends on
 * this interface; timeouts, retries and correlation are added by decorators around it.
 */
export interface HttpClient {
  send(request: HttpRequest): Promise<Response>;
}

/** DI token for the shared client built by `CommonModule` (timeout → retries → correlation). */
export const HTTP_CLIENT = Symbol('HTTP_CLIENT');

export class HttpTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`timed out after ${timeoutMs} ms`);
    this.name = 'HttpTimeoutError';
  }
}

/** The concrete component: plain `fetch`. */
export class FetchHttpClient implements HttpClient {
  send({ method, url, headers, body, signal }: HttpRequest): Promise<Response> {
    return fetch(url, { method, headers, body: body as RequestInit['body'], signal });
  }
}
