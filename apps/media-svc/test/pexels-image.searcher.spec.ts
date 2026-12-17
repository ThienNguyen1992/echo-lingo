import { ImageCandidate } from '@echo-lingo/contracts';

import { ImageQuotaExhausted, ImageUnavailable } from '../src/images/image-searcher';
import { PexelsImageSearcher } from '../src/images/pexels-image.searcher';

import { json, ScriptedHttpClient } from './support/fake-http';

// T013 (feature 007, FR-007, FR-008, FR-011): the second service against recorded answers.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };
const OPTIONS = { apiKey: 'test-pexels-key-456', timeoutMs: 2500 };

function photo(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    width: 4000,
    height: 2667,
    url: `https://www.pexels.com/photo/street-market-${id}/`,
    photographer: 'Minh Tran',
    photographer_url: 'https://www.pexels.com/@minhtran',
    alt: 'Fruit sellers in a floating market',
    src: {
      large: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&h=650&w=940`,
      medium: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&h=350`,
    },
    ...overrides,
  };
}

describe('PexelsImageSearcher', () => {
  it('asks for ten medium landscape photos and sends only the subject and the key', async () => {
    const http = new ScriptedHttpClient([json({ photos: [photo(111)] })]);
    await new PexelsImageSearcher(http, OPTIONS).search('floating market', CONTEXT);
    const request = http.requests[0];
    const url = new URL(String(request?.url));
    expect(url.origin + url.pathname).toBe('https://api.pexels.com/v1/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'floating market',
      per_page: '10',
      orientation: 'landscape',
      size: 'medium',
    });
    expect(request?.headers?.authorization).toBe('test-pexels-key-456');
    expect(request?.retry).toBe(false);
    expect(String(request?.url)).not.toContain('test-pexels-key');
  });

  it('maps a photo to a candidate with the id as text and no use report', async () => {
    const http = new ScriptedHttpClient([json({ photos: [photo(111), photo(222)] })]);
    const outcome = await new PexelsImageSearcher(http, OPTIONS).search('market', CONTEXT);
    expect(outcome.candidates.map((item) => item.imageId)).toEqual(['111', '222']);
    const first = outcome.candidates[0];
    expect(ImageCandidate.safeParse(first).success).toBe(true);
    expect(first).toMatchObject({
      provider: 'pexels',
      width: 4000,
      height: 2667,
      alt: 'Fruit sellers in a floating market',
      photographer: 'Minh Tran',
      photographerUrl: 'https://www.pexels.com/@minhtran',
      pageUrl: 'https://www.pexels.com/photo/street-market-111/',
    });
    expect(first?.url.startsWith('https://images.pexels.com/photos/111/')).toBe(true);
    expect(first?.reportUrl).toBeUndefined();
  });

  it('returns an empty list when nothing is found', async () => {
    const http = new ScriptedHttpClient([json({ total_results: 0, photos: [] })]);
    expect(await new PexelsImageSearcher(http, OPTIONS).search('zzzz', CONTEXT)).toEqual({
      candidates: [],
      source: 'api',
    });
  });

  it('drops photos that fail the filters', async () => {
    const http = new ScriptedHttpClient([
      json({
        photos: [
          photo(1, { photographer: '' }),
          photo(2, { width: 2000, height: 3000 }),
          photo(3, { width: 800, height: 500 }),
          photo(4, {
            src: { large: 'https://example.com/a.jpg', medium: 'https://example.com/b.jpg' },
          }),
          photo(5),
        ],
      }),
    ]);
    const outcome = await new PexelsImageSearcher(http, OPTIONS).search('market', CONTEXT);
    expect(outcome.candidates.map((item) => item.imageId)).toEqual(['5']);
  });

  it('turns 429 into "allowance used up"', async () => {
    const http = new ScriptedHttpClient([new Response('slow down', { status: 429 })]);
    await expect(
      new PexelsImageSearcher(http, OPTIONS).search('market', CONTEXT),
    ).rejects.toBeInstanceOf(ImageQuotaExhausted);
  });

  it('turns 5xx, a network failure and a malformed answer into "not available"', async () => {
    const answers = [
      new Response('oops', { status: 502 }),
      new Error('timeout'),
      new Response('not json', { status: 200 }),
    ];
    for (const answer of answers) {
      const http = new ScriptedHttpClient([answer]);
      await expect(
        new PexelsImageSearcher(http, OPTIONS).search('market', CONTEXT),
      ).rejects.toBeInstanceOf(ImageUnavailable);
    }
  });

  it('treats an answer of the wrong shape as an empty list', async () => {
    const http = new ScriptedHttpClient([json({ photos: 'nope' }), json([])]);
    const searcher = new PexelsImageSearcher(http, OPTIONS);
    expect((await searcher.search('a', CONTEXT)).candidates).toEqual([]);
    expect((await searcher.search('b', CONTEXT)).candidates).toEqual([]);
  });
});
