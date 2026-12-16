import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { HttpVideoFinder } from '../src/videos/http-video.finder';

// T014 (feature 006, FR-012, FR-027, FR-029): the finder asks media-svc and never throws.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const CONFIG = { MEDIA_SVC_URL: 'http://media-svc:4003', VIDEO_TOOL_TIMEOUT_MS: 6000 };

const VIDEO = {
  videoId: 'dQw4w9WgXcQ',
  title: 'How pho is made',
  channel: 'Street Food Hanoi',
  durationSec: 412,
  thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  hasCaptions: true,
  description: 'A walk through a pho kitchen.',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function finderAnswering(answer: Response | Error) {
  const requests: HttpRequest[] = [];
  const http: HttpClient = {
    async send(request) {
      requests.push(request);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
  return { finder: new HttpVideoFinder(http, CONFIG), requests };
}

describe('HttpVideoFinder', () => {
  it('asks media-svc for the topic and level, sending only those and the learner header', async () => {
    const { finder, requests } = finderAnswering(
      json({ status: 'ok', source: 'api', videos: [VIDEO] }),
    );
    const outcome = await finder.find('how pho is made', 'A2', USER);
    expect(outcome).toEqual({ status: 'ok', videos: [VIDEO] });
    const [request] = requests;
    expect(request?.method).toBe('GET');
    const url = new URL(String(request?.url));
    expect(url.origin).toBe('http://media-svc:4003');
    expect(url.pathname).toBe('/videos/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'how pho is made', level: 'A2' });
    expect(request?.headers).toEqual({ 'x-user-id': USER });
    expect(request?.timeoutMs).toBe(6000);
    expect(request?.retry).toBe(false);
    expect(request?.body).toBeUndefined();
  });

  it('answers none when media-svc found nothing', async () => {
    const { finder } = finderAnswering(json({ status: 'none', source: 'api', videos: [] }));
    expect(await finder.find('nothing', 'B1', USER)).toEqual({ status: 'none' });
  });

  it('answers limit on 429', async () => {
    const { finder } = finderAnswering(json({ code: 'VIDEO_LIMIT' }, 429));
    expect(await finder.find('pho', 'B1', USER)).toEqual({ status: 'limit' });
  });

  it.each([
    ['503 quota', () => json({ code: 'VIDEO_QUOTA_EXHAUSTED' }, 503)],
    ['503 unavailable', () => json({ code: 'VIDEO_UNAVAILABLE' }, 503)],
    ['500', () => json({}, 500)],
    ['400', () => json({}, 400)],
    ['a body that is not JSON', () => new Response('<html>')],
    ['a body of the wrong shape', () => json({ status: 'ok', videos: 'many' })],
    [
      'a video with an unsafe id',
      () => json({ status: 'ok', source: 'api', videos: [{ ...VIDEO, videoId: 'a/b' }] }),
    ],
    ['a network failure', () => new Error('connect ECONNREFUSED')],
    ['a timeout', () => Object.assign(new Error('timed out'), { name: 'HttpTimeoutError' })],
  ])('answers unavailable on %s', async (_name, answer) => {
    const { finder } = finderAnswering(answer());
    expect(await finder.find('pho', 'B1', USER)).toEqual({ status: 'unavailable' });
  });

  it('does not log the topic', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { finder } = finderAnswering(new Error('boom for a very private topic'));
    await finder.find('a very private topic', 'B1', USER);
    const logged = warn.mock.calls.map((call) => String(call[0])).join(' ');
    warn.mockRestore();
    expect(logged).not.toContain('private');
    expect(logged.length).toBeGreaterThan(0);
  });
});
