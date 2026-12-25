import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import type { Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';

/** A 5xx from speech-svc: counts against the breaker (a 4xx is about the request, not an outage). */
class SpeechServerError extends Error {
  constructor(readonly status: number) {
    super(`speech-svc answered ${status}`);
  }
}

const isAbort = (error: unknown): boolean =>
  (error as { name?: unknown } | null)?.name === 'AbortError';

/** Fails fast while speech-svc keeps failing (`opossum`, Decorator); a caller's abort never counts. */
export function speechBreaker(
  http: HttpClient,
  logger: Logger,
  name: string,
): CircuitBreaker<[HttpRequest], Response> {
  const send = async (request: HttpRequest): Promise<Response> => {
    const response = await http.send(request);
    if (response.status >= 500) {
      await response.body?.cancel();
      throw new SpeechServerError(response.status);
    }
    return response;
  };
  const breaker = new CircuitBreaker(send, {
    timeout: false,
    volumeThreshold: 5,
    errorThresholdPercentage: 50,
    resetTimeout: 15_000,
    allowWarmUp: false,
    errorFilter: isAbort,
  });
  breaker.on('open', () => logger.warn(`${name} circuit breaker opened`));
  breaker.on('close', () => logger.log(`${name} circuit breaker closed`));
  return breaker;
}

/** Why a call failed, without anything the learner said. */
export function failureReason(error: unknown): string {
  if ((error as { code?: unknown } | null)?.code === 'EOPENBREAKER') return 'circuit open';
  return error instanceof Error ? error.name : 'error';
}
