import { ImageLimitReached, ImageQuotaExhausted, ImageSearcher } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';

export interface FallbackOptions {
  /** Time all the services may take together (FR-009: 5 s). */
  totalTimeoutMs: number;
}

/**
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * asks the first service; when it has no allowance, fails or finds nothing, asks the next (FR-007).
 * Photos found by any service are returned at once. When no service had photos, the answer is an
 * empty list if at least one of them answered, else the last error. The learner's own limit is
 * not a service failure and passes straight through. All of it must fit in the total time.
 */
export class FallbackImageSearcher extends ImageSearcher {
  constructor(
    private readonly chain: readonly ImageSearcher[],
    private readonly options: FallbackOptions,
  ) {
    super();
  }

  async search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    const deadline = AbortSignal.timeout(this.options.totalTimeoutMs);
    const signal = context.signal ? AbortSignal.any([context.signal, deadline]) : deadline;
    let lastError: unknown;
    let answered = false;
    for (const searcher of this.chain) {
      if (signal.aborted) break;
      try {
        const outcome = await searcher.search(subject, { ...context, signal });
        if (outcome.candidates.length > 0) return outcome;
        answered = true;
      } catch (error) {
        if (error instanceof ImageLimitReached) throw error;
        lastError = error;
      }
    }
    if (answered) return { candidates: [], source: 'api' };
    throw lastError ?? new ImageQuotaExhausted('no photo service is set up');
  }
}
