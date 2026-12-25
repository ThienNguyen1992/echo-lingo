import { CachedImageSearcher } from '../src/images/cached-image.searcher';
import { FakeImageSearcher } from '../src/images/fake-image.searcher';
import { ImageBudget } from '../src/images/image-budget';
import type { ImageSearcher } from '../src/images/image-searcher';
import { ImageUnavailable } from '../src/images/image-searcher';

import { MemoryMediaStore } from './support/memory-media.store';

// T015 (feature 007, FR-010, FR-014, FR-030, SC-006): the same subject is not searched twice in a day.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };
const TTL = 86_400;

function setup() {
  const store = new MemoryMediaStore();
  const budget = new ImageBudget(store, {
    perLearnerPerHour: 20,
    providerHourlyLimit: { unsplash: 45, pexels: 180 },
  });
  const fake = new FakeImageSearcher();
  return { store, budget, fake, cached: new CachedImageSearcher(fake, store, budget, TTL) };
}

describe('CachedImageSearcher', () => {
  it('searches once and serves the next ask, however the subject is written, from the cache', async () => {
    const { cached, fake, budget } = setup();
    const first = await cached.search('Da Nang!', CONTEXT);
    const second = await cached.search('  da   nang ', CONTEXT);
    expect(first.source).toBe('api');
    expect(second.source).toBe('cache');
    expect(second.candidates).toEqual(first.candidates);
    expect(fake.calls).toBe(1);
    expect((await budget.usage()).cacheHits).toBe(1);
  });

  it('keeps the entry for 24 hours under the key of the data model', async () => {
    const { cached, store } = setup();
    await cached.search('Eiffel Tower', CONTEXT);
    expect(store.keys()).toContain('img:search:eiffel tower');
    expect(await store.ttl('img:search:eiffel tower')).toBe(TTL);
    store.advance((TTL + 1) * 1000);
    expect(await store.getJson('img:search:eiffel tower')).toBeNull();
  });

  it('asks again after the entry expired', async () => {
    const { cached, fake, store } = setup();
    await cached.search('louvre', CONTEXT);
    store.advance((TTL + 1) * 1000);
    expect((await cached.search('louvre', CONTEXT)).source).toBe('api');
    expect(fake.calls).toBe(2);
  });

  it('never stores an empty list or a failure', async () => {
    const { cached, fake, store } = setup();
    expect((await cached.search('nothing-found', CONTEXT)).candidates).toEqual([]);
    await expect(cached.search('unavailable', CONTEXT)).rejects.toBeInstanceOf(ImageUnavailable);
    expect(store.keys()).toEqual([]);
    await cached.search('nothing-found', CONTEXT);
    expect(fake.calls).toBe(3);
  });

  it('searches as usual when the cache cannot be read, and does not fail when it cannot be written', async () => {
    const { cached, fake, store } = setup();
    store.down = true;
    const outcome = await cached.search('paris', CONTEXT);
    expect(outcome.source).toBe('api');
    expect(outcome.candidates).toHaveLength(4);
    expect(fake.calls).toBe(1);
  });

  it('ignores an entry that is not a list of photos', async () => {
    const { cached, store, fake } = setup();
    await store.setJson('img:search:paris', { candidates: [{ nope: true }] }, TTL);
    expect((await cached.search('paris', CONTEXT)).source).toBe('api');
    expect(fake.calls).toBe(1);
    await store.setJson('img:search:rome', 'garbage', TTL);
    expect((await cached.search('rome', CONTEXT)).source).toBe('api');
  });

  it('does not put the subject in the log', async () => {
    const { store, budget } = setup();
    const failing: ImageSearcher = new FakeImageSearcher({ failing: true });
    const cached = new CachedImageSearcher(failing, store, budget, TTL);
    const spy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await cached.search('secret subject', CONTEXT).catch(() => undefined);
    const written = spy.mock.calls.map((call) => String(call[0])).join('');
    spy.mockRestore();
    expect(written).not.toContain('secret subject');
  });
});
