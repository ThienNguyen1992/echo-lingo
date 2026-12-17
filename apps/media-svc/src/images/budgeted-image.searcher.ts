import type { ImageProvider } from '@echo-lingo/contracts';

import type { ImageBudget } from './image-budget';
import { ImageQuotaExhausted, ImageSearcher, ImageUnavailable } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): charges one service's
 * hour before a call to it, and throws `ImageQuotaExhausted` when the hour is used so the
 * fallback starts at once, without waiting for a 429 from the service (research R3). When the
 * counters cannot be read the call does not start: an allowance that cannot be counted is not spent.
 */
export class BudgetedImageSearcher extends ImageSearcher {
  constructor(
    private readonly inner: ImageSearcher,
    private readonly budget: ImageBudget,
    private readonly provider: ImageProvider,
  ) {
    super();
  }

  async search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    try {
      await this.budget.chargeProvider(this.provider);
    } catch (error) {
      if (error instanceof ImageQuotaExhausted) throw error;
      throw new ImageUnavailable('the search allowance could not be counted');
    }
    return this.inner.search(subject, context);
  }
}
