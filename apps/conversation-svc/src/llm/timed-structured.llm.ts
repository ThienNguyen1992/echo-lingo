import { setTimeout as sleep } from 'node:timers/promises';

import { Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';

import { LlmError } from './llm-provider';
import { StructuredLlm } from './structured-llm';
import type { StructuredRequest } from './structured-llm';

export interface TimedOptions {
  /** Time for all attempts together (FR-019: 10 s for a draft). */
  budgetMs: number;
  /** Extra attempts for transient failures, while the budget lasts. */
  retries: number;
  /** Wait before a retry. */
  backoffMs: number;
  /** Failed calls (within the rolling window) that open the breaker. */
  breakerFailures: number;
  /** How long an open breaker fails fast before letting one call through. */
  breakerResetMs: number;
}

export const DEFAULT_TIMED: Omit<TimedOptions, 'budgetMs'> = {
  retries: 1,
  backoffMs: 500,
  breakerFailures: 5,
  breakerResetMs: 30_000,
};

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): wraps any StructuredLlm
 * with one time budget for all attempts, one retry of a transient failure inside it, and a circuit
 * breaker (`opossum`) that fails fast while the model keeps failing (research R6, Principle VII).
 * Generating a topic has no side effect, so a retry is safe. A refusal (`blocked`) is never retried
 * and does not count against the breaker.
 */
export class TimedStructuredLlm extends StructuredLlm {
  private readonly logger = new Logger(TimedStructuredLlm.name);
  private readonly breaker: CircuitBreaker<[() => Promise<unknown>], unknown>;

  constructor(
    private readonly inner: StructuredLlm,
    private readonly options: TimedOptions,
  ) {
    super();
    this.breaker = new CircuitBreaker((call: () => Promise<unknown>) => call(), {
      timeout: false,
      volumeThreshold: options.breakerFailures,
      errorThresholdPercentage: 50,
      resetTimeout: options.breakerResetMs,
      allowWarmUp: false,
      errorFilter: (error: unknown) => error instanceof LlmError && error.kind === 'blocked',
    });
    this.breaker.on('open', () => this.logger.warn('structured LLM circuit breaker opened'));
    this.breaker.on('close', () => this.logger.log('structured LLM circuit breaker closed'));
  }

  get breakerOpen(): boolean {
    return this.breaker.opened;
  }

  async generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    const budgetMs = request.budgetMs ?? this.options.budgetMs;
    const budget = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
    try {
      return await this.breaker.fire(() => this.withRetry(request, budget));
    } catch (error) {
      if ((error as { code?: string }).code === 'EOPENBREAKER') {
        throw new LlmError('unavailable', 'the model keeps failing (circuit open)');
      }
      if (budget.aborted && !signal.aborted) {
        throw new LlmError('unavailable', `no answer within ${budgetMs} ms`, {
          transient: true,
        });
      }
      throw toLlmError(error);
    }
  }

  private async withRetry(request: StructuredRequest, budget: AbortSignal): Promise<unknown> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await untilAborted(this.inner.generateObject(request, budget), budget);
      } catch (error) {
        const failure = toLlmError(error);
        if (budget.aborted || !failure.transient || attempt >= this.options.retries) throw failure;
        this.logger.warn(`structured ${request.purpose} attempt ${attempt + 1} failed, retrying`);
        await sleep(this.options.backoffMs, undefined, { signal: budget }).catch(() => undefined);
        if (budget.aborted) throw failure;
      }
    }
  }
}

/** `call`, or a rejection as soon as `signal` aborts (an adapter that ignores the signal). */
function untilAborted<T>(call: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new LlmError('unavailable', 'aborted'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new LlmError('unavailable', 'aborted', { transient: true }));
    signal.addEventListener('abort', onAbort, { once: true });
    void call.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Any failure as an LlmError; an unknown one is treated as a short outage. */
function toLlmError(error: unknown): LlmError {
  return error instanceof LlmError
    ? error
    : new LlmError('unavailable', String(error), { transient: true, cause: error });
}
