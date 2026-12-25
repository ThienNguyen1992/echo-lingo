import { ImageCandidate } from '@echo-lingo/contracts';

import { ImageQuotaExhausted, ImageUnavailable } from '../src/images/image-searcher';
import { UnsplashImageSearcher } from '../src/images/unsplash-image.searcher';

import { json, ScriptedHttpClient } from './support/fake-http';

// T012 (feature 007, FR-005, FR-008, FR-011, FR-035): the adapter against recorded answers.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };
const OPTIONS = { accessKey: 'test-access-key-123', timeoutMs: 2500 };

function photo(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    width: 5472,
    height: 3648,
    alt_description: 'a quiet beach at sunrise',
    description: null,
    urls: {
      regular: `https://images.unsplash.com/photo-${id}?ixid=abc&w=1080&q=80`,
      small: `https://images.unsplash.com/photo-${id}?ixid=abc&w=400&q=80`,
    },
    user: { name: 'Lan Pham', links: { html: 'https://unsplash.com/@lanpham' } },
    links: {
      html: `https://unsplash.com/photos/${id}`,
      download_location: `https://api.unsplash.com/photos/${id}/download?ixid=abc`,
    },
    ...overrides,
  };
}

describe('UnsplashImageSearcher', () => {
  it('asks for ten landscape photos with the strict filter and sends only the subject and the key', async () => {
    const http = new ScriptedHttpClient([json({ results: [photo('a1')] })]);
    await new UnsplashImageSearcher(http, OPTIONS).search('My Khe beach', CONTEXT);
    const request = http.requests[0];
    const url = new URL(String(request?.url));
    expect(url.origin + url.pathname).toBe('https://api.unsplash.com/search/photos');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'My Khe beach',
      per_page: '10',
      orientation: 'landscape',
      content_filter: 'high',
    });
    expect(request?.headers?.authorization).toBe('Client-ID test-access-key-123');
    expect(request?.retry).toBe(false);
    expect(String(request?.url)).not.toContain('test-access-key');
  });

  it('maps a photo to a candidate with the referral parameters on both links', async () => {
    const http = new ScriptedHttpClient([json({ results: [photo('a1'), photo('b2')] })]);
    const outcome = await new UnsplashImageSearcher(http, OPTIONS).search('beach', CONTEXT);
    expect(outcome.source).toBe('api');
    expect(outcome.candidates.map((item) => item.imageId)).toEqual(['a1', 'b2']);
    const first = outcome.candidates[0];
    expect(ImageCandidate.safeParse(first).success).toBe(true);
    expect(first).toMatchObject({
      provider: 'unsplash',
      url: 'https://images.unsplash.com/photo-a1?ixid=abc&w=1080&q=80',
      thumbUrl: 'https://images.unsplash.com/photo-a1?ixid=abc&w=400&q=80',
      width: 5472,
      height: 3648,
      alt: 'a quiet beach at sunrise',
      photographer: 'Lan Pham',
      photographerUrl: 'https://unsplash.com/@lanpham?utm_source=echolingo&utm_medium=referral',
      pageUrl: 'https://unsplash.com/photos/a1?utm_source=echolingo&utm_medium=referral',
      reportUrl: 'https://api.unsplash.com/photos/a1/download?ixid=abc',
    });
  });

  it('uses the description when there is no alt text, and an empty text when there is neither', async () => {
    const http = new ScriptedHttpClient([
      json({
        results: [
          photo('a1', { alt_description: null, description: 'Fishing boats at dawn' }),
          photo('a2', { alt_description: null, description: null }),
        ],
      }),
    ]);
    const outcome = await new UnsplashImageSearcher(http, OPTIONS).search('boats', CONTEXT);
    expect(outcome.candidates.map((item) => item.alt)).toEqual(['Fishing boats at dawn', '']);
  });

  it('returns an empty list, not an error, when nothing is found', async () => {
    const http = new ScriptedHttpClient([json({ total: 0, total_pages: 0, results: [] })]);
    const outcome = await new UnsplashImageSearcher(http, OPTIONS).search('zzzz', CONTEXT);
    expect(outcome).toEqual({ candidates: [], source: 'api' });
  });

  it('drops a photo with no user name, a portrait one, and one on another host', async () => {
    const http = new ScriptedHttpClient([
      json({
        results: [
          photo('no-name', { user: { name: null, links: { html: 'https://unsplash.com/@x' } } }),
          photo('portrait', { width: 2000, height: 3000 }),
          photo('premium', {
            urls: {
              regular: 'https://plus.unsplash.com/premium-1',
              small: 'https://plus.unsplash.com/premium-1',
            },
          }),
          photo('ok1'),
        ],
      }),
    ]);
    const outcome = await new UnsplashImageSearcher(http, OPTIONS).search('market', CONTEXT);
    expect(outcome.candidates.map((item) => item.imageId)).toEqual(['ok1']);
  });

  it('keeps a photo whose use report address is missing, without a report address', async () => {
    const bare = photo('a1', { links: { html: 'https://unsplash.com/photos/a1' } });
    const http = new ScriptedHttpClient([json({ results: [bare] })]);
    const outcome = await new UnsplashImageSearcher(http, OPTIONS).search('boats', CONTEXT);
    expect(outcome.candidates[0]?.reportUrl).toBeUndefined();
  });

  it('turns 403 and 429 into "allowance used up"', async () => {
    for (const status of [403, 429]) {
      const http = new ScriptedHttpClient([new Response('Rate Limit Exceeded', { status })]);
      await expect(
        new UnsplashImageSearcher(http, OPTIONS).search('beach', CONTEXT),
      ).rejects.toBeInstanceOf(ImageQuotaExhausted);
    }
  });

  it('turns 5xx, 401, a network failure and a broken answer into "not available"', async () => {
    const answers = [
      new Response('oops', { status: 503 }),
      new Response('no', { status: 401 }),
      new Error('socket hang up'),
      new Response('<html>', { status: 200 }),
    ];
    for (const answer of answers) {
      const http = new ScriptedHttpClient([answer]);
      await expect(
        new UnsplashImageSearcher(http, OPTIONS).search('beach', CONTEXT),
      ).rejects.toBeInstanceOf(ImageUnavailable);
    }
  });

  it('never puts the key in an error', async () => {
    const http = new ScriptedHttpClient([new Response('oops', { status: 500 })]);
    const error = await new UnsplashImageSearcher(http, OPTIONS)
      .search('beach', CONTEXT)
      .catch((caught: Error) => caught);
    expect(String((error as Error).message)).not.toContain('test-access-key');
  });
});
