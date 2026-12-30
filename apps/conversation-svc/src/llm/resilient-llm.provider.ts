import { setTimeout as sleep } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';

import { LlmError, LlmProvider } from './llm-provider';
import type { LlmEvent, LlmRequest } from './llm-provider';

export interface ResilienceOptions {
  /** Time for the first piece of text before the attempt counts as failed (research R5). */
  firstChunkTimeoutMs: number;
  /** Extra attempts, only before the first piece of text (a learner never sees text twice). */
  retries: number;
  /** Wait before retry n (ms); the last value is reused. */
  backoffMs: number[];
  /** A server `retry-after` longer than this is not waited for: the failure goes to the learner. */
  maxRetryAfterMs: number;
  /** Failed calls (within the rolling window) that open the breaker. */
  breakerFailures: number;
  /** How long an open breaker fails fast before letting one call through. */
  breakerResetMs: number;
}

export const DEFAULT_RESILIENCE: ResilienceOptions = {
  firstChunkTimeoutMs: 15_000,
  retries: 2,
  backoffMs: [500, 1500],
  maxRetryAfterMs: 5_000,
  breakerFailures: 5,
  breakerResetMs: 30_000,
};

type Iter = AsyncIterator<LlmEvent>;
interface Opened {
  iterator: Iter;
  first: IteratorResult<LlmEvent>;
  attempt: AbortController;
}

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): wraps any LlmProvider
 * with a first-chunk timeout, retries with backoff before the first chunk, and a circuit breaker
 * (`opossum`) that fails fast while the model keeps failing (research R5). A refusal (`blocked`)
 * is never retried and does not count against the breaker.
 */
export class ResilientLlmProvider extends LlmProvider {
  private readonly logger = new Logger(ResilientLlmProvider.name);
  private readonly breaker: CircuitBreaker<[() => Promise<Opened>], Opened>;

  constructor(
    private readonly inner: LlmProvider,
    private readonly options: ResilienceOptions = DEFAULT_RESILIENCE,
  ) {
    super();
    this.breaker = new CircuitBreaker((open: () => Promise<Opened>) => open(), {
      timeout: false,
      volumeThreshold: options.breakerFailures,
      errorThresholdPercentage: 50,
      resetTimeout: options.breakerResetMs,
      allowWarmUp: false,
      errorFilter: (error: unknown) => error instanceof LlmError && error.kind === 'blocked',
    });
    this.breaker.on('open', () => this.logger.warn('LLM circuit breaker opened'));
    this.breaker.on('close', () => this.logger.log('LLM circuit breaker closed'));
  }

  get breakerOpen(): boolean {
    return this.breaker.opened;
  }

  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    let opened: Opened;
    try {
      opened = await this.breaker.fire(() => this.openWithRetries(request, signal));
    } catch (error) {
      if (signal.aborted) return;
      if ((error as { code?: string }).code === 'EOPENBREAKER') {
        throw new LlmError('unavailable', 'the model keeps failing (circuit open)');
      }
      throw toLlmError(error);
    }
    const { iterator, first, attempt } = opened;
    try {
      if (first.done) return;
      yield first.value;
      while (!signal.aborted) {
        const next = await iterator.next();
        if (next.done || signal.aborted) return;
        yield next.value;
      }
    } finally {
      attempt.abort();
    }
  }

  /** Gets the first event, retrying transient failures; aborted → an empty stream. */
  private async openWithRetries(request: LlmRequest, signal: AbortSignal): Promise<Opened> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.openOnce(request, signal);
      } catch (error) {
        const failure = toLlmError(error);
        if (signal.aborted) return emptyStream();
        const wait = this.retryWait(failure, attempt);
        if (wait === undefined) throw failure;
        this.logger.warn(
          `LLM attempt ${attempt + 1} failed (${failure.kind}), retrying in ${wait} ms`,
        );
        await sleep(wait, undefined, { signal }).catch(() => undefined);
        if (signal.aborted) return emptyStream();
      }
    }
  }

  private async openOnce(request: LlmRequest, signal: AbortSignal): Promise<Opened> {
    const attempt = new AbortController();
    const onAbort = () => attempt.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    const iterator = this.inner
      .streamChat(request, AbortSignal.any([signal, attempt.signal]))
      [Symbol.asyncIterator]();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        attempt.abort(new DOMException('no reply in time', 'TimeoutError'));
        reject(
          new LlmError('unavailable', 'no reply within the first-chunk timeout', {
            transient: true,
          }),
        );
      }, this.options.firstChunkTimeoutMs);
    });
    try {
      const first = await Promise.race([iterator.next(), timeout]);
      return { iterator, first, attempt };
    } catch (error) {
      attempt.abort();
      throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }

  /** Milliseconds to wait before the next attempt, or undefined to give up. */
  private retryWait(failure: LlmError, attempt: number): number | undefined {
    if (!failure.transient || attempt >= this.options.retries) return undefined;
    const { retryAfterMs } = failure.options;
    if (retryAfterMs !== undefined) {
      return retryAfterMs <= this.options.maxRetryAfterMs ? retryAfterMs : undefined;
    }
    const { backoffMs } = this.options;
    return backoffMs[Math.min(attempt, backoffMs.length - 1)] ?? 0;
  }
}

function emptyStream(): Opened {
  const iterator: Iter = { next: () => Promise.resolve({ done: true, value: undefined }) };
  return { iterator, first: { done: true, value: undefined }, attempt: new AbortController() };
}

/** Any failure as an LlmError; an unknown one is treated as a short outage. */
function toLlmError(error: unknown): LlmError {
  return error instanceof LlmError
    ? error
    : new LlmError('unavailable', String(error), { transient: true, cause: error });
}
