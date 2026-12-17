import { BudgetedImageSearcher } from '../src/images/budgeted-image.searcher';
import { FakeImageSearcher } from '../src/images/fake-image.searcher';
import { ImageBudget } from '../src/images/image-budget';
import {
  ImageQuotaExhausted,
  ImageUnavailable,
  ImageLimitReached,
} from '../src/images/image-searcher';
import { LearnerLimitedImageSearcher } from '../src/images/learner-limited-image.searcher';

import { MemoryMediaStore } from './support/memory-media.store';

// T015 (feature 007, FR-007, FR-031): the two charges in front of a real search.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };

function setup(perLearnerPerHour = 5, unsplash = 2) {
  const store = new MemoryMediaStore();
  const budget = new ImageBudget(store, {
    perLearnerPerHour,
    providerHourlyLimit: { unsplash, pexels: 5 },
  });
  return { store, budget, fake: new FakeImageSearcher() };
}

describe('BudgetedImageSearcher', () => {
  it('lets a call through while the service hour has room, then throws "no allowance" without calling', async () => {
    const { budget, fake } = setup(5, 2);
    const searcher = new BudgetedImageSearcher(fake, budget, 'unsplash');
    await searcher.search('paris', CONTEXT);
    await searcher.search('rome', CONTEXT);
    await expect(searcher.search('oslo', CONTEXT)).rejects.toBeInstanceOf(ImageQuotaExhausted);
    expect(fake.calls).toBe(2);
  });

  it('does not search when the counters cannot be read', async () => {
    const { budget, store, fake } = setup();
    store.down = true;
    await expect(
      new BudgetedImageSearcher(fake, budget, 'unsplash').search('paris', CONTEXT),
    ).rejects.toBeInstanceOf(ImageUnavailable);
    expect(fake.calls).toBe(0);
  });
});

describe('LearnerLimitedImageSearcher', () => {
  it('charges the learner once per search and refuses past the hour', async () => {
    const { budget, fake } = setup(2);
    const searcher = new LearnerLimitedImageSearcher(fake, budget);
    await searcher.search('paris', CONTEXT);
    await searcher.search('rome', CONTEXT);
    await expect(searcher.search('oslo', CONTEXT)).rejects.toBeInstanceOf(ImageLimitReached);
    expect(fake.calls).toBe(2);
  });

  it('does not search when the counters cannot be read', async () => {
    const { budget, store, fake } = setup();
    store.down = true;
    await expect(
      new LearnerLimitedImageSearcher(fake, budget).search('paris', CONTEXT),
    ).rejects.toBeInstanceOf(ImageUnavailable);
    expect(fake.calls).toBe(0);
  });
});
