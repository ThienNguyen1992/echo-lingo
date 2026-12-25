import { ImageBudget } from '../src/images/image-budget';
import { ImageLimitReached, ImageQuotaExhausted } from '../src/images/image-searcher';

import { MemoryMediaStore } from './support/memory-media.store';

// T014 (feature 007, FR-031): each learner's hour, each service's hour, the day's figures.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const OTHER = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

function setup(options: { perLearnerPerHour?: number; unsplash?: number; pexels?: number } = {}) {
  let now = new Date('2026-12-17T10:15:00.000Z');
  const store = new MemoryMediaStore(() => now.getTime());
  const budget = new ImageBudget(store, {
    perLearnerPerHour: options.perLearnerPerHour ?? 3,
    providerHourlyLimit: { unsplash: options.unsplash ?? 2, pexels: options.pexels ?? 2 },
    now: () => now,
  });
  return { store, budget, setNow: (value: string) => (now = new Date(value)) };
}

describe('ImageBudget', () => {
  it('counts the searches, the hits and each service of the day', async () => {
    const { budget } = setup();
    await budget.chargeLearner(USER);
    await budget.chargeProvider('unsplash');
    await budget.chargeLearner(USER);
    await budget.chargeProvider('unsplash');
    await budget.chargeProvider('pexels');
    await budget.recordHit();
    expect(await budget.usage()).toEqual({
      day: '2026-12-17',
      searches: 2,
      cacheHits: 1,
      unsplash: 2,
      pexels: 1,
    });
  });

  it('refuses a learner past their hour, with the seconds to the next hour', async () => {
    const { budget } = setup({ perLearnerPerHour: 2 });
    await budget.chargeLearner(USER);
    await budget.chargeLearner(USER);
    const error = await budget.chargeLearner(USER).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ImageLimitReached);
    expect((error as ImageLimitReached).retryAfterSec).toBe(45 * 60);
    await expect(budget.chargeLearner(OTHER)).resolves.toBeUndefined();
  });

  it('starts a new hour for the learner and for each service', async () => {
    const { budget, setNow } = setup({ perLearnerPerHour: 1, unsplash: 1 });
    await budget.chargeLearner(USER);
    await budget.chargeProvider('unsplash');
    await expect(budget.chargeLearner(USER)).rejects.toBeInstanceOf(ImageLimitReached);
    await expect(budget.chargeProvider('unsplash')).rejects.toBeInstanceOf(ImageQuotaExhausted);
    setNow('2026-12-17T11:00:01.000Z');
    await expect(budget.chargeLearner(USER)).resolves.toBeUndefined();
    await expect(budget.chargeProvider('unsplash')).resolves.toBeUndefined();
  });

  it('limits each service on its own and does not count a refused call in the day', async () => {
    const { budget } = setup({ unsplash: 1, pexels: 5 });
    await budget.chargeProvider('unsplash');
    await expect(budget.chargeProvider('unsplash')).rejects.toBeInstanceOf(ImageQuotaExhausted);
    await budget.chargeProvider('pexels');
    const usage = await budget.usage();
    expect(usage.unsplash).toBe(1);
    expect(usage.pexels).toBe(1);
  });

  it('uses the keys of the data model and keeps the day counters three days', async () => {
    const { budget, store } = setup();
    await budget.chargeLearner(USER);
    await budget.chargeProvider('pexels');
    expect(store.keys().sort()).toEqual([
      `img:limit:${USER}:2026121710`,
      'img:provider:pexels:2026121710',
      'img:quota:20261217:pexels',
      'img:quota:20261217:searches',
    ]);
    expect(await store.ttl('img:quota:20261217:searches')).toBe(3 * 24 * 3600);
    expect(await store.ttl('img:provider:pexels:2026121710')).toBe(2 * 3600);
  });

  it('throws when the store is down (the decorators turn that into "not available")', async () => {
    const { budget, store } = setup();
    store.down = true;
    await expect(budget.chargeLearner(USER)).rejects.toThrow('store is down');
    await expect(budget.chargeProvider('unsplash')).rejects.toThrow('store is down');
  });
});
