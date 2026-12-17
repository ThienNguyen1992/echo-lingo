import { ResilientCall } from '../resilience/resilient-call';

import {
  ImageLimitReached,
  ImageQuotaExhausted,
  ImageSearcher,
  ImageUnavailable,
} from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';

export interface ImageResilienceOptions {
  /** Time one service may take (FR-009: 2.5 s each, two services within 5 s). */
  timeoutMs: number;
  volumeThreshold?: number;
  resetTimeoutMs?: number;
}

/** Answers that are not a fault of the service: they never count against the breaker. */
const isExpected = (error: unknown): boolean =>
  error instanceof ImageQuotaExhausted || error instanceof ImageLimitReached;

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): a deadline and a circuit
 * breaker around one photo service (constitution Principle VII), done by the shared
 * `ResilientCall`. Each service has its own instance, so one service's breaker opening does not
 * stop the other. Every failure that is not an allowance answer becomes `ImageUnavailable`.
 */
export class ResilientImageSearcher extends ImageSearcher {
  private readonly call: ResilientCall<ImageSearchOutcome>;

  constructor(
    private readonly inner: ImageSearcher,
    options: ImageResilienceOptions,
    label = 'photo search',
  ) {
    super();
    this.call = new ResilientCall({
      ...options,
      label,
      isExpected,
      isUnavailable: (error) => error instanceof ImageUnavailable,
      unavailable: (reason) => new ImageUnavailable(reason),
    });
  }

  search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    return this.call.execute(
      (signal) => this.inner.search(subject, { ...context, signal }),
      context.signal,
    );
  }
}
