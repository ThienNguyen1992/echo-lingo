import { Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';

export interface ResilientCallOptions {
  /** Time one call may take in all, in ms. */
  timeoutMs: number;
  /** Failures in a window before the breaker opens. Tests use a small number. */
  volumeThreshold?: number;
  resetTimeoutMs?: number;
  /** For the log lines ("video search", "image search"); never anything about the request. */
  label: string;
  /** Answers that are not a fault of the service (an allowance): never count against the breaker. */
  isExpected: (error: unknown) => boolean;
  /** The caller's own "service not available" error, which passes through untouched. */
  isUnavailable: (error: unknown) => boolean;
  /** Builds that error from a short reason (timeout, open breaker, any other failure). */
  unavailable: (reason: string) => Error;
}

type Call<R> = (signal: AbortSignal) => Promise<R>;

/**
 * A deadline and a circuit breaker (`opossum`) around one outbound call (constitution Principle
 * VII). Extract Class refactoring (https://refactoring.guru/extract-class): this was inside
 * `ResilientVideoSearcher` and is now shared with `ResilientImageSearcher`. Every failure that is
 * not an expected answer becomes the caller's "unavailable" error, so the caller has two cases to
 * tell the learner about. While the service keeps failing the breaker answers at once without
 * calling it.
 */
export class ResilientCall<R> {
  private readonly logger: Logger;
  private readonly breaker: CircuitBreaker<[Call<R>, AbortSignal?], R>;

  constructor(private readonly options: ResilientCallOptions) {
    this.logger = new Logger(`ResilientCall:${options.label}`);
    this.breaker = new CircuitBreaker(
      (call: Call<R>, outer?: AbortSignal) => this.run(call, outer),
      {
        timeout: false,
        volumeThreshold: options.volumeThreshold ?? 5,
        errorThresholdPercentage: 50,
        resetTimeout: options.resetTimeoutMs ?? 30_000,
        allowWarmUp: false,
        errorFilter: options.isExpected,
      },
    );
    this.breaker.on('open', () => this.logger.warn(`${options.label} circuit breaker opened`));
    this.breaker.on('close', () => this.logger.log(`${options.label} circuit breaker closed`));
  }

  /** Runs `call` with a signal that aborts at the deadline or when `signal` aborts. */
  async execute(call: Call<R>, signal?: AbortSignal): Promise<R> {
    try {
      return await this.breaker.fire(call, signal);
    } catch (error) {
      if (this.options.isExpected(error) || this.options.isUnavailable(error)) throw error;
      throw this.options.unavailable(
        this.breaker.opened
          ? `the ${this.options.label} is paused`
          : `the ${this.options.label} failed`,
      );
    }
  }

  private run(call: Call<R>, outer: AbortSignal | undefined): Promise<R> {
    const deadline = AbortSignal.timeout(this.options.timeoutMs);
    const signal = outer ? AbortSignal.any([outer, deadline]) : deadline;
    const aborted = new Promise<never>((_resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => reject(this.options.unavailable(`the ${this.options.label} timed out`)),
        { once: true },
      );
    });
    // The loser of the race is ignored: the abort also stops the call inside.
    return Promise.race([call(signal), aborted]);
  }
}
