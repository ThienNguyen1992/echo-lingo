import 'reflect-metadata';

import { ImageSearchResult, ImageUsage } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { FakeImageFetcher } from '../src/images/fake-image.fetcher';
import { FakeImageSearcher } from '../src/images/fake-image.searcher';
import { ImageFetcher } from '../src/images/image-fetcher';
import { ImageUseReporter } from '../src/images/image-use-reporter';
import { BASE_IMAGE_SEARCHERS } from '../src/images/images.module';
import type { BaseImageSearcher } from '../src/images/images.module';
import { MEDIA_STORE } from '../src/store/media-store';

import { MemoryMediaStore } from './support/memory-media.store';

// T069, T074 (feature 007, US6, FR-030, FR-031): cache reuse after normalisation, failures not
// cached, 21st real search per hour refused with IMAGE_LIMIT + Retry-After while cache hits and
// other learners keep working, and GET /images/usage counters under img:quota.

const ALICE = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const BOB = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

describe('ImagesService & quota counters (T069, T074)', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let store: MemoryMediaStore;
  let unsplash: FakeImageSearcher;
  let pexels: FakeImageSearcher;

  async function start(env: Record<string, string> = {}, failFirst = false): Promise<void> {
    Object.assign(process.env, { REDIS_URL: 'redis://127.0.0.1:9', ...env });
    store = new MemoryMediaStore();
    unsplash = new FakeImageSearcher({ provider: 'unsplash', failing: failFirst });
    pexels = new FakeImageSearcher({ provider: 'pexels' });
    const bases: BaseImageSearcher[] = [
      { provider: 'unsplash', searcher: unsplash },
      { provider: 'pexels', searcher: pexels },
    ];
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MEDIA_STORE)
      .useValue(store)
      .overrideProvider(BASE_IMAGE_SEARCHERS)
      .useValue(bases)
      .overrideProvider(ImageFetcher)
      .useValue(new FakeImageFetcher())
      .overrideProvider(ImageUseReporter)
      .useValue({ report: async () => undefined })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }

  afterEach(async () => {
    await app.close();
    process.env = { ...savedEnv };
  });

  const search = (q: string, user = ALICE) =>
    request(app.getHttpServer()).get('/images/search').query({ q }).set('x-user-id', user);
  const usage = async () =>
    ImageUsage.parse((await request(app.getHttpServer()).get('/images/usage').expect(200)).body);

  it('normalises "Da Nang!" and "da  nang" to one search and one cache hit', async () => {
    await start();
    const first = ImageSearchResult.parse((await search('Da Nang!').expect(200)).body);
    const second = ImageSearchResult.parse((await search('da  nang', BOB).expect(200)).body);

    expect(first).toMatchObject({ status: 'ok', source: 'api' });
    expect(second).toMatchObject({ status: 'ok', source: 'cache', images: first.images });
    expect(unsplash.calls).toBe(1);
    expect(await usage()).toMatchObject({ searches: 1, cacheHits: 1, unsplash: 1, pexels: 0 });
  });

  it('does not store a failed or empty search in the cache', async () => {
    await start();
    await search('unavailable').expect(503);
    await search('nothing').expect(200);
    expect(store.keys().filter((key) => key.startsWith('img:search:'))).toEqual([]);

    await search('unavailable').expect(503);
    await search('nothing').expect(200);
    expect(unsplash.calls).toBe(4);
  });

  it('refuses the 21st real search in an hour with IMAGE_LIMIT + Retry-After, keeps cache & others', async () => {
    await start();
    for (let i = 1; i <= 20; i += 1) {
      await search(`subject-${i}`).expect(200);
    }
    const cached = ImageSearchResult.parse((await search('SUBJECT-1!').expect(200)).body);
    expect(cached.source).toBe('cache');

    const refused = await search('subject-21').expect(429);
    expect(refused.body.code).toBe('IMAGE_LIMIT');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);

    // Another learner is unaffected, and Alice can still read cached results.
    await search('subject-21', BOB).expect(200);
    expect((await search('subject-2').expect(200)).body.source).toBe('cache');
    expect(unsplash.calls).toBe(21);
  });

  it('tracks img:quota day counters for searches, cacheHits, unsplash and pexels', async () => {
    await start();
    await search('beach').expect(200);
    await search('beach', BOB).expect(200);
    unsplash.failing = true;
    await search('market').expect(200);

    const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    expect(await store.counter(`img:quota:${day}:searches`)).toBe(2);
    expect(await store.counter(`img:quota:${day}:hits`)).toBe(1);
    expect(await store.counter(`img:quota:${day}:unsplash`)).toBe(2);
    expect(await store.counter(`img:quota:${day}:pexels`)).toBe(1);
    expect(await usage()).toMatchObject({ searches: 2, cacheHits: 1, unsplash: 2, pexels: 1 });
  });
});
