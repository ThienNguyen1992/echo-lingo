import { SearchBudget } from '../src/videos/search-budget';
import { VideoLimitReached, VideoQuotaExhausted } from '../src/videos/video-searcher';

import { MemoryMediaStore } from './support/memory-media.store';

// T010 (feature 006, FR-016): the day's counters and each learner's hour.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const OTHER = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

function setup(options: { perLearnerPerHour?: number; dailyUnitLimit?: number } = {}) {
  let now = new Date('2026-12-16T10:15:00.000Z');
  const store = new MemoryMediaStore(() => now.getTime());
  const budget = new SearchBudget(store, {
    perLearnerPerHour: 3,
    dailyUnitLimit: 1000,
    ...options,
    now: () => now,
  });
  return { store, budget, setNow: (value: string) => (now = new Date(value)) };
}

describe('SearchBudget', () => {
  it('counts searches and units of the day', async () => {
    const { budget } = setup();
    await budget.charge(USER);
    await budget.charge(USER);
    await budget.recordHit();
    expect(await budget.usage()).toEqual({
      day: '2026-12-16',
      searches: 2,
      units: 202,
      cacheHits: 1,
    });
  });

  it('stops a learner after their searches of the hour, and not another learner', async () => {
    const { budget } = setup({ perLearnerPerHour: 2 });
    await budget.charge(USER);
    await budget.charge(USER);
    await expect(budget.charge(USER)).rejects.toBeInstanceOf(VideoLimitReached);
    await expect(budget.charge(OTHER)).resolves.toBeUndefined();
  });

  it('tells how long to wait: the seconds left in the hour', async () => {
    const { budget } = setup({ perLearnerPerHour: 1 });
    await budget.charge(USER);
    const error = await budget.charge(USER).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(VideoLimitReached);
    expect((error as VideoLimitReached).retryAfterSec).toBe(45 * 60);
  });

  it('lets the learner search again in the next hour', async () => {
    const { budget, setNow } = setup({ perLearnerPerHour: 1 });
    await budget.charge(USER);
    setNow('2026-12-16T11:00:01.000Z');
    await expect(budget.charge(USER)).resolves.toBeUndefined();
  });

  it('refuses new searches when the day would pass the unit limit, without charging the learner', async () => {
    const { budget, store } = setup({ dailyUnitLimit: 250, perLearnerPerHour: 10 });
    await budget.charge(USER);
    await budget.charge(USER);
    await expect(budget.charge(USER)).rejects.toBeInstanceOf(VideoQuotaExhausted);
    expect(await store.counter(`media:limit:${USER}:2026121610`)).toBe(2);
    expect((await budget.usage()).units).toBe(202);
  });

  it('starts a new count on the next day', async () => {
    const { budget, setNow } = setup({ dailyUnitLimit: 150, perLearnerPerHour: 10 });
    await budget.charge(USER);
    await expect(budget.charge(USER)).rejects.toBeInstanceOf(VideoQuotaExhausted);
    setNow('2026-12-17T00:00:05.000Z');
    await expect(budget.charge(USER)).resolves.toBeUndefined();
    expect(await budget.usage()).toMatchObject({ day: '2026-12-17', searches: 1, units: 101 });
  });
});
