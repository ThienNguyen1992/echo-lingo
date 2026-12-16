import 'reflect-metadata';

import { VideoSearchResult, VideoUsage } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { FakeVideoSearcher } from '../src/videos/fake-video.searcher';
import { VIDEO_STORE } from '../src/videos/video-store';
import { BASE_VIDEO_SEARCHER } from '../src/videos/videos.module';

import { MemoryVideoStore } from './support/memory-video.store';

// T050 (feature 006, US5, FR-013, FR-014, FR-015): the same topic is not paid for twice.

const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const DAY_SEC = 86_400;

describe('video results are reused', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let fake: FakeVideoSearcher;
  let store: MemoryVideoStore;

  beforeEach(async () => {
    Object.assign(process.env, { REDIS_URL: 'redis://127.0.0.1:9' });
    fake = new FakeVideoSearcher();
    store = new MemoryVideoStore();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(VIDEO_STORE)
      .useValue(store)
      .overrideProvider(BASE_VIDEO_SEARCHER)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    process.env = { ...savedEnv };
  });

  const search = async (topic: string, level = 'B1') =>
    VideoSearchResult.parse(
      (
        await request(app.getHttpServer())
          .get('/videos/search')
          .query({ q: topic, level })
          .set('x-user-id', USER)
          .expect(200)
      ).body,
    );
  const usage = async () =>
    VideoUsage.parse((await request(app.getHttpServer()).get('/videos/usage').expect(200)).body);

  it.each([
    'how pho is made',
    'HOW PHO IS MADE',
    '  how   pho  is   made  ',
    'How pho is made?!',
    'how, pho, is made.',
  ])('gives "%s" the same entry as the first request', async (variant) => {
    expect((await search('how pho is made')).source).toBe('api');
    const again = await search(variant);
    expect(again.source).toBe('cache');
    expect(fake.calls).toBe(1);
    expect(store.keys().filter((key) => key.startsWith('media:videos:'))).toHaveLength(1);
  });

  it('keeps a different topic apart', async () => {
    await search('pho');
    expect((await search('sushi')).source).toBe('api');
    expect(fake.calls).toBe(2);
  });

  it('forgets an entry after the 24 hours and searches again', async () => {
    await search('pho');
    store.advance((DAY_SEC - 60) * 1000);
    expect((await search('pho')).source).toBe('cache');
    store.advance((DAY_SEC + 60) * 1000);
    expect((await search('pho')).source).toBe('api');
    expect(fake.calls).toBe(2);
  });

  it('serves a B2 learner and an A1 learner differently from one stored set (FR-015)', async () => {
    const a1 = await search('pho', 'A1');
    const b2 = await search('pho', 'B2');
    expect(fake.calls).toBe(1);
    expect(b2.source).toBe('cache');
    const ids = (r: VideoSearchResult) => r.videos.map((v) => v.videoId);
    expect(ids(b2)).not.toEqual(ids(a1));
    expect(a1.videos[0]?.durationSec).toBeLessThanOrEqual(5 * 60);
  });

  it('shows one search and its hits on /videos/usage', async () => {
    await search('pho');
    await search('PHO');
    await search('pho!', 'C1');
    expect(await usage()).toMatchObject({ searches: 1, units: 101, cacheHits: 2 });
  });

  it.each([
    ['nothing', 'finds nothing'],
    ['unavailable', 'fails'],
    ['quota', 'is refused by the service'],
  ])('leaves no entry when a search for "%s" %s (FR-013)', async (topic) => {
    await request(app.getHttpServer())
      .get('/videos/search')
      .query({ q: topic })
      .set('x-user-id', USER);
    expect(store.keys().filter((key) => key.startsWith('media:videos:'))).toEqual([]);
    // The next request really searches again.
    const before = fake.calls;
    await request(app.getHttpServer())
      .get('/videos/search')
      .query({ q: topic })
      .set('x-user-id', USER);
    expect(fake.calls).toBe(before + 1);
  });
});
