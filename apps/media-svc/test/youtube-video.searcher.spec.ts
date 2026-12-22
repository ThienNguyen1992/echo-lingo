import { VideoQuotaExhausted, VideoUnavailable } from '../src/videos/video-searcher';
import { parseDuration, YoutubeVideoSearcher } from '../src/videos/youtube-video.searcher';

import { json, ScriptedHttpClient } from './support/fake-http';

// T009 (feature 006, FR-009, FR-025, FR-027): the adapter against recorded answers of the API.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };
const OPTIONS = { apiKey: 'test-key-123', timeoutMs: 5000 };

const searchAnswer = (...ids: string[]) =>
  json({ items: ids.map((videoId) => ({ id: { kind: 'youtube#video', videoId } })) });

function item(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    snippet: {
      title: `Title of ${id}`,
      channelTitle: 'A Channel',
      description: 'About the video',
      thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } },
    },
    contentDetails: { duration: 'PT7M12S', caption: 'true' },
    status: { embeddable: true, privacyStatus: 'public' },
    ...overrides,
  };
}

describe('parseDuration', () => {
  it.each([
    ['PT7M12S', 432],
    ['PT1H', 3600],
    ['PT45S', 45],
    ['PT20M', 1200],
    ['P0D', 0],
    ['nonsense', 0],
  ])('reads %s as %i seconds', (text, seconds) => {
    expect(parseDuration(text)).toBe(seconds);
  });
});

describe('YoutubeVideoSearcher', () => {
  it('searches then reads the details, in two calls, keeping the order of relevance', async () => {
    const http = new ScriptedHttpClient([
      searchAnswer('bbb', 'aaa'),
      json({ items: [item('aaa'), item('bbb')] }),
    ]);
    const outcome = await new YoutubeVideoSearcher(http, OPTIONS).search(
      'how pho is made',
      CONTEXT,
    );
    expect(outcome.source).toBe('api');
    expect(outcome.candidates.map((video) => video.videoId)).toEqual(['bbb', 'aaa']);
    expect(outcome.candidates[0]).toMatchObject({
      title: 'Title of bbb',
      channel: 'A Channel',
      durationSec: 432,
      hasCaptions: true,
      thumbnailUrl: 'https://i.ytimg.com/vi/bbb/hqdefault.jpg',
    });
    expect(http.requests).toHaveLength(2);
  });

  it('asks for embeddable, strictly safe, English-first videos and sends only the topic and the key', async () => {
    const http = new ScriptedHttpClient([searchAnswer('aaa'), json({ items: [item('aaa')] })]);
    await new YoutubeVideoSearcher(http, OPTIONS).search('how pho is made', CONTEXT);
    const first = new URL(String(http.requests[0]?.url));
    expect(first.pathname).toBe('/youtube/v3/search');
    expect(Object.fromEntries(first.searchParams)).toEqual({
      part: 'snippet',
      type: 'video',
      q: 'how pho is made',
      maxResults: '10',
      videoEmbeddable: 'true',
      safeSearch: 'strict',
      relevanceLanguage: 'en',
      key: 'test-key-123',
    });
    const second = new URL(String(http.requests[1]?.url));
    expect(second.pathname).toBe('/youtube/v3/videos');
    expect(second.searchParams.get('id')).toBe('aaa');
    for (const request of http.requests) {
      expect(request.retry).toBe(false);
      expect(request.timeoutMs).toBe(5000);
      expect(request.headers ?? {}).not.toHaveProperty('x-user-id');
      expect(String(request.url)).not.toContain(CONTEXT.userId);
    }
  });

  it('drops videos that cannot be embedded, are too long, are live, private, age-restricted or not English', async () => {
    const http = new ScriptedHttpClient([
      searchAnswer('ok1', 'noembed', 'long', 'live', 'priv', 'adult', 'viet', 'unlabelled', 'engb'),
      json({
        items: [
          item('ok1'),
          item('noembed', { status: { embeddable: false, privacyStatus: 'public' } }),
          item('long', { contentDetails: { duration: 'PT20M1S', caption: 'false' } }),
          item('live', { contentDetails: { duration: 'P0D', caption: 'false' } }),
          item('priv', { status: { embeddable: true, privacyStatus: 'private' } }),
          item('adult', {
            contentDetails: {
              duration: 'PT5M',
              caption: 'true',
              contentRating: { ytRating: 'ytAgeRestricted' },
            },
          }),
          item('viet', {
            snippet: { title: 'Phở', channelTitle: 'c', defaultAudioLanguage: 'vi' },
          }),
          item('unlabelled', { snippet: { title: 'No language', channelTitle: 'c' } }),
          item('engb', {
            snippet: { title: 'British', channelTitle: 'c', defaultLanguage: 'en-GB' },
          }),
        ],
      }),
    ]);
    const outcome = await new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT);
    expect(outcome.candidates.map((video) => video.videoId)).toEqual(['ok1', 'unlabelled', 'engb']);
  });

  it('keeps a 20 minute video and reads the captions flag', async () => {
    const http = new ScriptedHttpClient([
      searchAnswer('exact', 'nocap'),
      json({
        items: [
          item('exact', { contentDetails: { duration: 'PT20M', caption: 'true' } }),
          item('nocap', { contentDetails: { duration: 'PT5M', caption: 'false' } }),
        ],
      }),
    ]);
    const { candidates } = await new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT);
    expect(
      candidates.map((video) => [video.videoId, video.durationSec, video.hasCaptions]),
    ).toEqual([
      ['exact', 1200, true],
      ['nocap', 300, false],
    ]);
  });

  it('uses the standard picture address when the answer holds another host, and cuts long text', async () => {
    const http = new ScriptedHttpClient([
      searchAnswer('pic'),
      json({
        items: [
          item('pic', {
            snippet: {
              title: `  ${'T'.repeat(300)}\n`,
              channelTitle: 'C'.repeat(200),
              description: `line one\n\nline   two ${'d'.repeat(500)}`,
              thumbnails: { high: { url: 'https://evil.example.com/x.jpg' } },
            },
          }),
        ],
      }),
    ]);
    const [video] = (await new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT))
      .candidates;
    expect(video?.thumbnailUrl).toBe('https://i.ytimg.com/vi/pic/hqdefault.jpg');
    expect(video?.title).toHaveLength(200);
    expect(video?.channel).toHaveLength(120);
    expect(video?.description).toHaveLength(300);
    expect(video?.description.startsWith('line one line two')).toBe(true);
  });

  it('drops a video whose id could not be put in a player address', async () => {
    const http = new ScriptedHttpClient([searchAnswer('a/b'), json({ items: [item('a/b')] })]);
    expect(
      (await new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT)).candidates,
    ).toEqual([]);
  });

  it('makes only one call and finds nothing when the search has no results', async () => {
    const http = new ScriptedHttpClient([json({ items: [] })]);
    const outcome = await new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT);
    expect(outcome.candidates).toEqual([]);
    expect(http.requests).toHaveLength(1);
  });

  it.each(['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'])(
    'reports an exhausted allowance (%s)',
    async (reason) => {
      const body = { error: { code: 403, errors: [{ reason }] } };
      const http = new ScriptedHttpClient([json(body, 403)]);
      await expect(
        new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT),
      ).rejects.toBeInstanceOf(VideoQuotaExhausted);
    },
  );

  it.each([
    ['a 500', () => json({}, 500)],
    ['a 403 for another reason', () => json({ error: { errors: [{ reason: 'forbidden' }] } }, 403)],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 })],
  ])('reports the service as unavailable on %s', async (_name, answer) => {
    const http = new ScriptedHttpClient([answer()]);
    await expect(
      new YoutubeVideoSearcher(http, OPTIONS).search('pho', CONTEXT),
    ).rejects.toBeInstanceOf(VideoUnavailable);
  });

  it('reports the service as unavailable on a network failure, without the key in the message', async () => {
    const http = new ScriptedHttpClient([new Error('connect ECONNREFUSED ?key=test-key-123')]);
    const error = await new YoutubeVideoSearcher(http, OPTIONS)
      .search('pho', CONTEXT)
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(VideoUnavailable);
    expect(String((error as Error).message)).not.toContain('test-key-123');
  });
});
