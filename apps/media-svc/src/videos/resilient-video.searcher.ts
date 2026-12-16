import { Logger } from '@nestjs/common';
import CircuitBreaker from 'opossum';

import {
  VideoLimitReached,
  VideoQuotaExhausted,
  VideoSearcher,
  VideoUnavailable,
} from './video-searcher';
import type { VideoSearchContext, VideoSearchOutcome } from './video-searcher';

export interface ResilienceOptions {
  /** Time one search may take in all (FR-012: 5 s). */
  timeoutMs: number;
  /** Failures in a row's window before the breaker opens. Tests use a small number. */
  volumeThreshold?: number;
  resetTimeoutMs?: number;
}

/** Answers that are not a fault of the video service: they never count against the breaker. */
const isExpected = (error: unknown): boolean =>
  error instanceof VideoQuotaExhausted || error instanceof VideoLimitReached;

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): a deadline and a circuit
 * breaker (`opossum`) around a search (constitution Principle VII). Every failure that is not an
 * allowance answer becomes `VideoUnavailable`, so the caller has two cases to tell the learner
 * about. While the service keeps failing the breaker answers at once without calling it.
 */
export class ResilientVideoSearcher extends VideoSearcher {
  private readonly logger = new Logger(ResilientVideoSearcher.name);
  private readonly breaker: CircuitBreaker<[string, VideoSearchContext], VideoSearchOutcome>;

  constructor(
    private readonly inner: VideoSearcher,
    private readonly options: ResilienceOptions,
  ) {
    super();
    this.breaker = new CircuitBreaker(
      (topic: string, context: VideoSearchContext) => this.run(topic, context),
      {
        timeout: false,
        volumeThreshold: options.volumeThreshold ?? 5,
        errorThresholdPercentage: 50,
        resetTimeout: options.resetTimeoutMs ?? 30_000,
        allowWarmUp: false,
        errorFilter: isExpected,
      },
    );
    this.breaker.on('open', () => this.logger.warn('video search circuit breaker opened'));
    this.breaker.on('close', () => this.logger.log('video search circuit breaker closed'));
  }

  async search(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    try {
      return await this.breaker.fire(topic, context);
    } catch (error) {
      if (isExpected(error) || error instanceof VideoUnavailable) throw error;
      throw new VideoUnavailable(
        this.breaker.opened ? 'the video search is paused' : 'the video search failed',
      );
    }
  }

  private async run(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    const deadline = AbortSignal.timeout(this.options.timeoutMs);
    const signal = context.signal ? AbortSignal.any([context.signal, deadline]) : deadline;
    const aborted = new Promise<never>((_resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => reject(new VideoUnavailable('the video search timed out')),
        {
          once: true,
        },
      );
    });
    // The loser of the race is ignored: the abort also stops the call inside.
    return Promise.race([this.inner.search(topic, { ...context, signal }), aborted]);
  }
}
