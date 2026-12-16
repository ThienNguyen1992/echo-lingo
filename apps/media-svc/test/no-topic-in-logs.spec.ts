import 'reflect-metadata';

import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pino from 'pino';
import request from 'supertest';

import { FakeVideoSearcher } from '../src/videos/fake-video.searcher';
import { VIDEO_STORE } from '../src/videos/video-store';
import { BASE_VIDEO_SEARCHER } from '../src/videos/videos.module';

import { MemoryVideoStore } from './support/memory-video.store';

// T054 (feature 006, FR-029): what media-svc writes to its log is counts and the kind of failure,
// never the topic, the titles or who asked.

const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const TOPIC = 'secrettopic';

describe('media-svc logs', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let lines: string[];

  beforeAll(async () => {
    Object.assign(process.env, {
      REDIS_URL: 'redis://127.0.0.1:9',
      VIDEO_SEARCHES_PER_LEARNER_PER_HOUR: '3',
    });
    lines = [];
    jest.spyOn(pino, 'destination').mockReturnValue({
      write: (line: string) => lines.push(line),
    } as never);
    // Loaded after the spy: the logger module opens its destination when AppModule is evaluated.
    const { AppModule } = jest.requireActual<{ AppModule: Type<unknown> }>('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(VIDEO_STORE)
      .useValue(new MemoryVideoStore())
      .overrideProvider(BASE_VIDEO_SEARCHER)
      .useValue(new FakeVideoSearcher())
      .compile();
    app = moduleRef.createNestApplication();
    // What the services write through Nest's logger goes to the same list as the request lines.
    const write = (message: unknown) => void lines.push(String(message));
    app.useLogger({ log: write, warn: write, error: write, debug: write, verbose: write });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
    process.env = { ...savedEnv };
  });

  const search = (topic: string) =>
    request(app.getHttpServer()).get('/videos/search').query({ q: topic }).set('x-user-id', USER);

  it('holds no topic, no title and no learner id, for success, no result, failure and refusals', async () => {
    await search(`${TOPIC} pho`).expect(200);
    await search(`${TOPIC} pho`).expect(200); // from the cache
    await search(`${TOPIC} nothing`).expect(200);
    await search(`${TOPIC} unavailable`).expect(503);
    await search(`${TOPIC} quota`).expect(429); // the learner's hour is over (3 searches)
    const text = lines.join('\n').toLowerCase();
    expect(text.length).toBeGreaterThan(0);
    for (const secret of [TOPIC, 'pho broth', 'how pho is made', 'fake channel', USER]) {
      expect(text).not.toContain(secret.toLowerCase());
    }
    // What is there: the source and the counts.
    expect(text).toContain('source=api');
    expect(text).toContain('source=cache');
  });
});
