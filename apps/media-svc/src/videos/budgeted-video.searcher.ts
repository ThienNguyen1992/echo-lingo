import type { SearchBudget } from './search-budget';
import {
  VideoLimitReached,
  VideoQuotaExhausted,
  VideoSearcher,
  VideoUnavailable,
} from './video-searcher';
import type { VideoSearchContext, VideoSearchOutcome } from './video-searcher';

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): charges the learner's
 * hour and the day's units before a real search (FR-016). It sits inside the cache, so a cached
 * topic is never charged. When the counters cannot be read the search does not start: an
 * allowance that cannot be counted is not spent.
 */
export class BudgetedVideoSearcher extends VideoSearcher {
  constructor(
    private readonly inner: VideoSearcher,
    private readonly budget: SearchBudget,
  ) {
    super();
  }

  async search(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    try {
      await this.budget.charge(context.userId);
    } catch (error) {
      if (error instanceof VideoLimitReached || error instanceof VideoQuotaExhausted) throw error;
      throw new VideoUnavailable('the search allowance could not be counted');
    }
    return this.inner.search(topic, context);
  }
}
