import { ResilientCall } from '../resilience/resilient-call';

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
 * breaker around a search (constitution Principle VII), done by the shared `ResilientCall`. Every
 * failure that is not an allowance answer becomes `VideoUnavailable`.
 */
export class ResilientVideoSearcher extends VideoSearcher {
  private readonly call: ResilientCall<VideoSearchOutcome>;

  constructor(
    private readonly inner: VideoSearcher,
    options: ResilienceOptions,
  ) {
    super();
    this.call = new ResilientCall({
      ...options,
      label: 'video search',
      isExpected,
      isUnavailable: (error) => error instanceof VideoUnavailable,
      unavailable: (reason) => new VideoUnavailable(reason),
    });
  }

  search(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    return this.call.execute(
      (signal) => this.inner.search(topic, { ...context, signal }),
      context.signal,
    );
  }
}
