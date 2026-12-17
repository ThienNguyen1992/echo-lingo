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

// T017 (feature 007, contracts/rest-and-events.md §1): the four internal routes on the fakes.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const OTHER = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
const REPORT = 'https://api.unsplash.com/photos/a1B2c3/download';

describe('media-svc images', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let store: MemoryMediaStore;
  let reported: string[];
  let unsplash: FakeImageSearcher;
  let pexels: FakeImageSearcher;

  async function start(env: Record<string, string> = {}, failFirst = false): Promise<void> {
    Object.assign(process.env, { REDIS_URL: 'redis://127.0.0.1:9', ...env });
    store = new MemoryMediaStore();
    reported = [];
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
      .useValue({ report: async (url: string) => void reported.push(url) })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }

  const search = (query: string, user: string | null = USER) => {
    const call = request(app.getHttpServer()).get(`/images/search${query}`);
    return user ? call.set('x-user-id', user) : call;
  };

  afterEach(async () => {
    await app.close();
    process.env = { ...savedEnv };
  });

  it('answers ok with up to ten photos, from a real search first', async () => {
    await start();
    const res = await search('?q=My%20Khe%20beach').expect(200);
    const body = ImageSearchResult.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.source).toBe('api');
    expect(body.images.length).toBeGreaterThanOrEqual(1);
    expect(body.images[0]?.provider).toBe('unsplash');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('serves the same subject from the cache, with no second search and no charge', async () => {
    await start();
    await search('?q=Da%20Nang').expect(200);
    const second = ImageSearchResult.parse(
      (await search('?q=da%20%20nang!', OTHER).expect(200)).body,
    );
    expect(second.source).toBe('cache');
    expect(unsplash.calls).toBe(1);
    const usage = ImageUsage.parse(
      (await request(app.getHttpServer()).get('/images/usage').expect(200)).body,
    );
    expect(usage).toMatchObject({ searches: 1, cacheHits: 1, unsplash: 1, pexels: 0 });
  });

  it('asks the second service when the first fails', async () => {
    await start({}, true);
    const body = ImageSearchResult.parse((await search('?q=paris').expect(200)).body);
    expect(body.images.every((photo) => photo.provider === 'pexels')).toBe(true);
    expect(pexels.calls).toBe(1);
  });

  it('answers "none" for a subject with no photo', async () => {
    await start();
    const body = ImageSearchResult.parse((await search('?q=nothing-found').expect(200)).body);
    expect(body).toEqual({ status: 'none', source: 'api', images: [] });
  });

  it.each([
    ['no subject', ''],
    ['an empty subject', '?q='],
    ['a list of subjects', '?q=paris%3Blouvre'],
    ['a subject that is too long', `?q=${'a'.repeat(81)}`],
    ['a subject given twice', '?q=a&q=b'],
  ])('refuses %s with 400', async (_name, query) => {
    await start();
    const res = await search(query).expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('refuses a search without the learner id, as the video search does', async () => {
    await start();
    await search('?q=paris', null).expect(401);
  });

  it("answers 429 IMAGE_LIMIT with Retry-After after the learner's hour, for that learner only", async () => {
    await start({ IMAGE_SEARCHES_PER_LEARNER_PER_HOUR: '2' });
    await search('?q=a1').expect(200);
    await search('?q=a2').expect(200);
    const limited = await search('?q=a3').expect(429);
    expect(limited.body.code).toBe('IMAGE_LIMIT');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    await search('?q=a3', OTHER).expect(200);
  });

  it('answers 503 IMAGE_QUOTA_EXHAUSTED and IMAGE_UNAVAILABLE', async () => {
    await start();
    unsplash.failing = false;
    const noAllowance = await search('?q=quota').expect(503);
    expect(noAllowance.body.code).toBe('IMAGE_QUOTA_EXHAUSTED');
    const down = await search('?q=unavailable').expect(503);
    expect(down.body.code).toBe('IMAGE_UNAVAILABLE');
  });

  it('returns the bytes of an allowed photo with its type', async () => {
    await start();
    const res = await request(app.getHttpServer())
      .get('/images/content')
      .query({ url: 'https://images.unsplash.com/fake-paris-1?w=1080' })
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect((res.body as Buffer).subarray(1, 4).toString()).toBe('PNG');
  });

  it('refuses an address that is not allowed (400), a removed photo (404), and a missing address', async () => {
    await start();
    const get = (url?: string) =>
      request(app.getHttpServer())
        .get('/images/content')
        .query(url ? { url } : {});
    expect((await get('http://images.unsplash.com/a.jpg').expect(400)).body.code).toBe(
      'VALIDATION_FAILED',
    );
    expect((await get('https://evil.example/a.jpg').expect(400)).body.code).toBe(
      'VALIDATION_FAILED',
    );
    expect((await get('https://images.pexels.com/photos/gone/a.jpeg').expect(404)).body.code).toBe(
      'IMAGE_GONE',
    );
    await get().expect(400);
  });

  it('accepts a use report only for an Unsplash download address, and sends it in the background', async () => {
    await start();
    await request(app.getHttpServer())
      .post('/images/report')
      .send({ reportUrl: REPORT })
      .expect(204);
    expect(reported).toEqual([REPORT]);
    for (const reportUrl of [
      'https://api.unsplash.com/photos/a1/likes',
      'https://evil.example/photos/a1/download',
      'http://api.unsplash.com/photos/a1/download',
      'nonsense',
    ]) {
      await request(app.getHttpServer()).post('/images/report').send({ reportUrl }).expect(400);
    }
    await request(app.getHttpServer()).post('/images/report').send({}).expect(400);
    expect(reported).toHaveLength(1);
  });
});
