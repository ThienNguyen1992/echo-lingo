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

// T012 (feature 006, contracts/rest-and-events.md §1): the two internal routes on the fake searcher.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const OTHER = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

describe('media-svc videos', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let fake: FakeVideoSearcher;
  let store: MemoryVideoStore;

  async function start(env: Record<string, string> = {}): Promise<void> {
    Object.assign(process.env, { REDIS_URL: 'redis://127.0.0.1:9', ...env });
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
  }

  const search = (query: string, user: string | null = USER) => {
    const call = request(app.getHttpServer()).get(`/videos/search${query}`);
    return user ? call.set('x-user-id', user) : call;
  };

  afterEach(async () => {
    await app.close();
    process.env = { ...savedEnv };
  });

  it('answers ok with one to three videos for a level, from a real search first', async () => {
    await start();
    const res = await search('?q=how%20pho%20is%20made&level=A1').expect(200);
    const body = VideoSearchResult.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.source).toBe('api');
    expect(body.videos.length).toBeGreaterThanOrEqual(1);
    expect(body.videos.length).toBeLessThanOrEqual(3);
    expect(body.videos[0]?.durationSec).toBeLessThanOrEqual(5 * 60);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('serves the second request of the same topic from the cache and chooses per level', async () => {
    await start();
    const a1 = VideoSearchResult.parse((await search('?q=pho&level=A1').expect(200)).body);
    const c2 = VideoSearchResult.parse((await search('?q=PHO!&level=C2').expect(200)).body);
    expect(c2.source).toBe('cache');
    expect(fake.calls).toBe(1);
    expect(c2.videos.map((v) => v.videoId)).not.toEqual(a1.videos.map((v) => v.videoId));
  });

  it('defaults the level to B1', async () => {
    await start();
    const without = VideoSearchResult.parse((await search('?q=pho').expect(200)).body);
    const b1 = VideoSearchResult.parse((await search('?q=pho&level=B1').expect(200)).body);
    expect(without.videos).toEqual(b1.videos);
  });

  it('answers none when nothing passed the rules', async () => {
    await start();
    const body = VideoSearchResult.parse((await search('?q=nothing').expect(200)).body);
    expect(body).toEqual({ status: 'none', source: 'api', videos: [] });
  });

  it.each([
    ['a missing topic', ''],
    ['an empty topic', '?q=%20%20'],
    ['a topic over 120 characters', `?q=${'x'.repeat(121)}`],
    ['a bad level', '?q=pho&level=Z9'],
    ['two topics', '?q=a&q=b'],
    ['a topic of punctuation only', '?q=%3F%21'],
  ])('answers 400 for %s', async (_name, query) => {
    await start();
    const res = await search(query).expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(fake.calls).toBe(0);
  });

  it('answers 401 without a learner id', async () => {
    await start();
    await search('?q=pho', null).expect(401);
  });

  it('answers 429 VIDEO_LIMIT with Retry-After when a learner used their hour, but not for others or the cache', async () => {
    await start({ VIDEO_SEARCHES_PER_LEARNER_PER_HOUR: '1' });
    await search('?q=pho').expect(200);
    const res = await search('?q=sushi').expect(429);
    expect(res.body.code).toBe('VIDEO_LIMIT');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    await search('?q=sushi', OTHER).expect(200);
    expect((await search('?q=pho').expect(200)).body.source).toBe('cache');
  });

  it('answers 503 VIDEO_QUOTA_EXHAUSTED for a new topic once the day is used up, and still serves cached ones', async () => {
    await start({ VIDEO_DAILY_UNIT_LIMIT: '101' });
    await search('?q=pho').expect(200);
    const res = await search('?q=sushi').expect(503);
    expect(res.body.code).toBe('VIDEO_QUOTA_EXHAUSTED');
    await search('?q=pho').expect(200);
  });

  it('answers 503 VIDEO_QUOTA_EXHAUSTED when the video service says its allowance is used up', async () => {
    await start();
    expect((await search('?q=quota').expect(503)).body.code).toBe('VIDEO_QUOTA_EXHAUSTED');
  });

  it('answers 503 VIDEO_UNAVAILABLE on failure, without technical detail, and does not remember it', async () => {
    await start();
    const res = await search('?q=unavailable').expect(503);
    expect(res.body.code).toBe('VIDEO_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toMatch(/stack|Error:|redis|youtube/i);
    expect(store.keys().filter((key) => key.startsWith('media:videos:'))).toEqual([]);
  });

  it('reports the day on /videos/usage', async () => {
    await start();
    await search('?q=pho').expect(200);
    await search('?q=pho').expect(200);
    const usage = VideoUsage.parse(
      (await request(app.getHttpServer()).get('/videos/usage').expect(200)).body,
    );
    expect(usage).toMatchObject({ searches: 1, units: 101, cacheHits: 1 });
  });
});
