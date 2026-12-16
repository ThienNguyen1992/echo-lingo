import 'reflect-metadata';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { FakeVideoSearcher } from '../src/videos/fake-video.searcher';
import { VIDEO_STORE } from '../src/videos/video-store';
import { BASE_VIDEO_SEARCHER } from '../src/videos/videos.module';

import { MemoryVideoStore } from './support/memory-video.store';

// T051 (feature 006, US5, FR-016): the learner's hour and the day's allowance, and what a cache
// hit costs (nothing).

const ALICE = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const BOB = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

describe('search limits', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let fake: FakeVideoSearcher;

  async function start(env: Record<string, string>): Promise<void> {
    Object.assign(process.env, { REDIS_URL: 'redis://127.0.0.1:9', ...env });
    fake = new FakeVideoSearcher();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(VIDEO_STORE)
      .useValue(new MemoryVideoStore())
      .overrideProvider(BASE_VIDEO_SEARCHER)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }

  afterEach(async () => {
    await app.close();
    process.env = { ...savedEnv };
  });

  const search = (topic: string, user = ALICE) =>
    request(app.getHttpServer()).get('/videos/search').query({ q: topic }).set('x-user-id', user);

  it("refuses a learner's searches over their hour with 429, but not their cached topics or others", async () => {
    await start({ VIDEO_SEARCHES_PER_LEARNER_PER_HOUR: '2' });
    await search('pho').expect(200);
    await search('sushi').expect(200);
    // A cache hit is free, even when it would be the third search of the hour.
    expect((await search('PHO!').expect(200)).body.source).toBe('cache');
    expect((await search('sushi').expect(200)).body.source).toBe('cache');

    const refused = await search('ramen').expect(429);
    expect(refused.body.code).toBe('VIDEO_LIMIT');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(fake.calls).toBe(2);
    // Another learner is not affected, and the cached topics still answer the refused one.
    await search('ramen', BOB).expect(200);
    await search('pho').expect(200);
  });

  it('refuses new topics with 503 VIDEO_QUOTA_EXHAUSTED once the day is used up, and still answers cached ones', async () => {
    await start({ VIDEO_DAILY_UNIT_LIMIT: '202' });
    await search('pho').expect(200);
    await search('sushi', BOB).expect(200);
    const refused = await search('ramen').expect(503);
    expect(refused.body.code).toBe('VIDEO_QUOTA_EXHAUSTED');
    expect(JSON.stringify(refused.body)).not.toMatch(/youtube|quota units|redis/i);
    expect(fake.calls).toBe(2);
    expect((await search('pho', BOB).expect(200)).body.source).toBe('cache');
    expect((await search('SUSHI').expect(200)).body.source).toBe('cache');
  });

  it("does not charge the learner's hour for a search that the day's allowance refused", async () => {
    await start({ VIDEO_DAILY_UNIT_LIMIT: '101', VIDEO_SEARCHES_PER_LEARNER_PER_HOUR: '1' });
    await search('pho', BOB).expect(200);
    await search('ramen').expect(503);
    // Alice still has her hour: the answer stays the day's, not her limit.
    expect((await search('udon').expect(503)).body.code).toBe('VIDEO_QUOTA_EXHAUSTED');
  });
});
