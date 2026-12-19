import 'reflect-metadata';

import { ImageSearchResult } from '@echo-lingo/contracts';
import type { ImageProvider } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { FakeImageFetcher } from '../src/images/fake-image.fetcher';
import { fakeCandidate } from '../src/images/fake-image.searcher';
import { ImageFetcher } from '../src/images/image-fetcher';
import { ImageQuotaExhausted, ImageSearcher, ImageUnavailable } from '../src/images/image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from '../src/images/image-searcher';
import { ImageUseReporter } from '../src/images/image-use-reporter';
import { BASE_IMAGE_SEARCHERS } from '../src/images/images.module';
import type { BaseImageSearcher } from '../src/images/images.module';
import { MEDIA_STORE } from '../src/store/media-store';

import { MemoryMediaStore } from './support/memory-media.store';

// T063 (feature 007, US5, FR-007, FR-009, FR-010): controller-level fallback between two
// scripted photo services — failure, allowance exhaustion, both down within 5 s, both empty, and
// neither failures nor empty results cached.

const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';

type SearchBehavior = (subject: string, context: ImageSearchContext) => Promise<ImageSearchOutcome>;

class ScriptedImageSearcher extends ImageSearcher {
  calls = 0;

  constructor(
    readonly provider: ImageProvider,
    private behavior: SearchBehavior,
  ) {
    super();
  }

  setBehavior(next: SearchBehavior): void {
    this.behavior = next;
  }

  search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    this.calls += 1;
    return this.behavior(subject, context);
  }
}

const okFrom = (provider: ImageProvider): SearchBehavior => {
  return async (subject) => ({ candidates: [fakeCandidate(provider, subject, 1)], source: 'api' });
};
const failWith = (error: Error): SearchBehavior => {
  return async () => {
    throw error;
  };
};
const emptyResult: SearchBehavior = async () => ({ candidates: [], source: 'api' });
const hangUntilAborted: SearchBehavior = (_subject, context) =>
  new Promise((_resolve, reject) => {
    context.signal?.addEventListener('abort', () => reject(new ImageUnavailable('timed out')), {
      once: true,
    });
  });

describe('media-svc image fallback (T063)', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let store: MemoryMediaStore;
  let unsplash: ScriptedImageSearcher;
  let pexels: ScriptedImageSearcher;

  async function start(
    firstBehavior: SearchBehavior,
    secondBehavior: SearchBehavior,
    env: Record<string, string> = {},
  ): Promise<void> {
    Object.assign(process.env, { REDIS_URL: 'redis://127.0.0.1:9', ...env });
    store = new MemoryMediaStore();
    unsplash = new ScriptedImageSearcher('unsplash', firstBehavior);
    pexels = new ScriptedImageSearcher('pexels', secondBehavior);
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

  const search = (subject: string) =>
    request(app.getHttpServer()).get('/images/search').query({ q: subject }).set('x-user-id', USER);

  afterEach(async () => {
    await app.close();
    process.env = { ...savedEnv };
  });

  it('falls back to the second service with its own label data when the first fails', async () => {
    await start(failWith(new ImageUnavailable('upstream down')), okFrom('pexels'));

    const res = await search('paris').expect(200);
    const body = ImageSearchResult.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.source).toBe('api');
    expect(body.images).toHaveLength(1);
    expect(body.images[0]).toMatchObject({
      provider: 'pexels',
      photographer: 'Lan Pham',
      photographerUrl: expect.stringContaining('https://www.pexels.com/'),
      pageUrl: expect.stringContaining('https://www.pexels.com/photo/'),
    });
    expect(body.images[0]?.reportUrl).toBeUndefined();
    expect(unsplash.calls).toBe(1);
    expect(pexels.calls).toBe(1);
  });

  it('falls back to the second service when the first runs out of allowance', async () => {
    await start(okFrom('unsplash'), okFrom('pexels'), { UNSPLASH_HOURLY_LIMIT: '1' });

    const first = ImageSearchResult.parse((await search('beach').expect(200)).body);
    expect(first.images[0]?.provider).toBe('unsplash');
    expect(unsplash.calls).toBe(1);
    expect(pexels.calls).toBe(0);

    const second = ImageSearchResult.parse((await search('market').expect(200)).body);
    expect(second.status).toBe('ok');
    expect(second.images[0]?.provider).toBe('pexels');
    expect(second.images[0]?.photographerUrl).toContain('https://www.pexels.com/');
    expect(unsplash.calls).toBe(1);
    expect(pexels.calls).toBe(1);
  });

  it('also falls back when the first service throws ImageQuotaExhausted directly', async () => {
    await start(failWith(new ImageQuotaExhausted('429')), okFrom('pexels'));

    const body = ImageSearchResult.parse((await search('hanoi').expect(200)).body);
    expect(body.status).toBe('ok');
    expect(body.images[0]?.provider).toBe('pexels');
    expect(unsplash.calls).toBe(1);
    expect(pexels.calls).toBe(1);
  });

  it('returns 503 IMAGE_UNAVAILABLE within 5 seconds when both services fail or time out', async () => {
    await start(hangUntilAborted, hangUntilAborted, { IMAGE_SEARCH_TIMEOUT_MS: '500' });

    const startedAt = Date.now();
    const res = await search('paris').expect(503);
    const elapsedMs = Date.now() - startedAt;

    expect(res.body.code).toBe('IMAGE_UNAVAILABLE');
    expect(elapsedMs).toBeLessThan(5000);
    expect(JSON.stringify(res.body)).not.toMatch(/unsplash|pexels|redis|stack|Error:/i);
  });

  it('returns status none when both services return no candidates', async () => {
    await start(emptyResult, emptyResult);

    const body = ImageSearchResult.parse((await search('obscure').expect(200)).body);
    expect(body).toEqual({ status: 'none', source: 'api', images: [] });
    expect(unsplash.calls).toBe(1);
    expect(pexels.calls).toBe(1);
  });

  it('never caches a failed search and calls the service again on the next request', async () => {
    await start(failWith(new ImageUnavailable()), failWith(new ImageUnavailable()));

    await search('paris').expect(503);
    expect(store.keys().filter((key) => key.startsWith('img:search:'))).toEqual([]);
    expect(unsplash.calls).toBe(1);

    unsplash.setBehavior(okFrom('unsplash'));
    const recovered = ImageSearchResult.parse((await search('paris').expect(200)).body);
    expect(recovered).toMatchObject({ status: 'ok', source: 'api' });
    expect(recovered.images[0]?.provider).toBe('unsplash');
    expect(unsplash.calls).toBe(2);
  });

  it('never caches an empty result and searches again on the next request', async () => {
    await start(emptyResult, emptyResult);

    const first = ImageSearchResult.parse((await search('da nang').expect(200)).body);
    expect(first).toEqual({ status: 'none', source: 'api', images: [] });
    expect(store.keys().filter((key) => key.startsWith('img:search:'))).toEqual([]);
    expect(unsplash.calls).toBe(1);
    expect(pexels.calls).toBe(1);

    unsplash.setBehavior(okFrom('unsplash'));
    const second = ImageSearchResult.parse((await search('da nang').expect(200)).body);
    expect(second).toMatchObject({ status: 'ok', source: 'api' });
    expect(second.images[0]?.provider).toBe('unsplash');
    expect(unsplash.calls).toBe(2);
  });
});
