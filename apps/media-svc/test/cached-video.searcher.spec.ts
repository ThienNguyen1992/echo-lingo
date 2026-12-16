import type { VideoCandidate } from '@echo-lingo/contracts';

import { BudgetedVideoSearcher } from '../src/videos/budgeted-video.searcher';
import { CachedVideoSearcher } from '../src/videos/cached-video.searcher';
import { FakeVideoSearcher } from '../src/videos/fake-video.searcher';
import { SearchBudget } from '../src/videos/search-budget';
import {
  VideoLimitReached,
  VideoQuotaExhausted,
  VideoUnavailable,
} from '../src/videos/video-searcher';

import { MemoryVideoStore } from './support/memory-video.store';

// T011 (feature 006, FR-013, FR-014, FR-015, FR-016): the cache and the budget around a search.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const CONTEXT = { userId: USER };

function setup(
  options: { perLearnerPerHour?: number; dailyUnitLimit?: number; ttlSec?: number } = {},
) {
  const clock = { now: Date.parse('2026-12-16T10:00:00.000Z') };
  const store = new MemoryVideoStore(() => clock.now);
  const fake = new FakeVideoSearcher();
  const budget = new SearchBudget(store, {
    perLearnerPerHour: options.perLearnerPerHour ?? 10,
    dailyUnitLimit: options.dailyUnitLimit ?? 9000,
    now: () => new Date(clock.now),
  });
  const searcher = new CachedVideoSearcher(
    new BudgetedVideoSearcher(fake, budget),
    store,
    budget,
    options.ttlSec ?? 86_400,
  );
  return { clock, store, fake, budget, searcher };
}

describe('CachedVideoSearcher', () => {
  it('searches once and serves the same topic from the cache with other casing and spacing', async () => {
    const { fake, searcher, budget } = setup();
    const first = await searcher.search('How pho is made', CONTEXT);
    const second = await searcher.search('  how PHO is   made!! ', CONTEXT);
    expect(first.source).toBe('api');
    expect(second.source).toBe('cache');
    expect(second.candidates).toEqual(first.candidates);
    expect(fake.calls).toBe(1);
    expect(await budget.usage()).toMatchObject({ searches: 1, units: 101, cacheHits: 1 });
  });

  it('does not charge a learner for a cache hit', async () => {
    const { searcher, store } = setup({ perLearnerPerHour: 1 });
    await searcher.search('pho', CONTEXT);
    await expect(searcher.search('pho', { userId: 'someone-else' })).resolves.toMatchObject({
      source: 'cache',
    });
    expect(await store.counter(`media:limit:${USER}:2026121610`)).toBe(1);
  });

  it('keeps the entry for the time to live, then searches again', async () => {
    const { clock, fake, searcher } = setup({ ttlSec: 100 });
    await searcher.search('pho', CONTEXT);
    clock.now += 99_000;
    await searcher.search('pho', CONTEXT);
    expect(fake.calls).toBe(1);
    clock.now += 2000;
    await searcher.search('pho', CONTEXT);
    expect(fake.calls).toBe(2);
  });

  it('stores the candidates and not the choice for one level (FR-015)', async () => {
    const { store, searcher } = setup();
    await searcher.search('pho', CONTEXT);
    const entry = (await store.getJson('media:videos:pho')) as { candidates: VideoCandidate[] };
    expect(entry.candidates.length).toBe(3);
  });

  it('does not store an empty result or a failure (FR-013)', async () => {
    const { fake, store, searcher } = setup();
    await searcher.search('nothing', CONTEXT);
    await expect(searcher.search('unavailable', CONTEXT)).rejects.toBeInstanceOf(VideoUnavailable);
    expect(store.keys().filter((key) => key.startsWith('media:videos:'))).toEqual([]);
    await searcher.search('nothing', CONTEXT);
    expect(fake.calls).toBe(3);
  });

  it('serves a cached topic after the day is used up, but refuses a new one', async () => {
    const { searcher } = setup({ dailyUnitLimit: 150 });
    await searcher.search('pho', CONTEXT);
    await expect(searcher.search('sushi', CONTEXT)).rejects.toBeInstanceOf(VideoQuotaExhausted);
    await expect(searcher.search('pho', CONTEXT)).resolves.toMatchObject({ source: 'cache' });
  });

  it('refuses a learner over their hourly limit, whatever the topic', async () => {
    const { searcher } = setup({ perLearnerPerHour: 1 });
    await searcher.search('pho', CONTEXT);
    await expect(searcher.search('sushi', CONTEXT)).rejects.toBeInstanceOf(VideoLimitReached);
  });

  it('treats an unreadable entry as a miss and a broken store as unavailable, not as a crash', async () => {
    const { store, fake, searcher } = setup();
    await store.setJson('media:videos:pho', { candidates: [{ nonsense: true }] }, 100);
    await expect(searcher.search('pho', CONTEXT)).resolves.toMatchObject({ source: 'api' });
    expect(fake.calls).toBe(1);
    store.down = true;
    await expect(searcher.search('sushi', CONTEXT)).rejects.toBeInstanceOf(VideoUnavailable);
    expect(fake.calls).toBe(1);
  });
});
