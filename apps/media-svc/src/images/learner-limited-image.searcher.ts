import type { ImageBudget } from './image-budget';
import { ImageLimitReached, ImageSearcher, ImageUnavailable } from './image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from './image-searcher';

/**
 * Decorator pattern (https://refactoring.guru/design-patterns/decorator): charges the learner's
 * hour before a real search (FR-031). It sits inside the cache, so a cached subject is never
 * charged, and outside the fallback, so one search is charged once however many services answer.
 */
export class LearnerLimitedImageSearcher extends ImageSearcher {
  constructor(
    private readonly inner: ImageSearcher,
    private readonly budget: ImageBudget,
  ) {
    super();
  }

  async search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    try {
      await this.budget.chargeLearner(context.userId);
    } catch (error) {
      if (error instanceof ImageLimitReached) throw error;
      throw new ImageUnavailable('the search allowance could not be counted');
    }
    return this.inner.search(subject, context);
  }
}
