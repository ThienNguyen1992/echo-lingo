import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { HttpImageFinder } from '../src/images/http-image.finder';

// T020 (feature 007, FR-009, FR-031, FR-035): the finder asks media-svc and never throws.
const USER = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const CONFIG = { MEDIA_SVC_URL: 'http://media-svc:4003', IMAGE_TOOL_TIMEOUT_MS: 6000 };

const PHOTO = {
  provider: 'unsplash',
  imageId: 'a1B2c3',
  url: 'https://images.unsplash.com/photo-1?w=1080',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  width: 4000,
  height: 2667,
  alt: 'Waves on a sandy beach at sunrise',
  photographer: 'Lan Pham',
  photographerUrl: 'https://unsplash.com/@lanpham?utm_source=echolingo&utm_medium=referral',
  pageUrl: 'https://unsplash.com/photos/a1B2c3?utm_source=echolingo&utm_medium=referral',
  reportUrl: 'https://api.unsplash.com/photos/a1B2c3/download',
};
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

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
  return { finder: new HttpImageFinder(http, CONFIG), requests };
}

describe('HttpImageFinder.find', () => {
  it('asks media-svc for the subject, sending only it and the learner header', async () => {
    const { finder, requests } = finderAnswering(
      json({ status: 'ok', source: 'api', images: [PHOTO] }),
    );
    expect(await finder.find('my khe beach', USER)).toEqual({ status: 'ok', images: [PHOTO] });
    const [request] = requests;
    expect(request?.method).toBe('GET');
    const url = new URL(String(request?.url));
    expect(url.origin + url.pathname).toBe('http://media-svc:4003/images/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'my khe beach' });
    expect(request?.headers).toEqual({ 'x-user-id': USER });
    expect(request?.timeoutMs).toBe(6000);
    expect(request?.retry).toBe(false);
  });

  it('answers "none" when media-svc searched and nothing passed', async () => {
    const { finder } = finderAnswering(json({ status: 'none', source: 'api', images: [] }));
    expect(await finder.find('zzzz', USER)).toEqual({ status: 'none' });
  });

  it('answers "limit" for the learner\'s hour', async () => {
    const { finder } = finderAnswering(json({ code: 'IMAGE_LIMIT' }, 429));
    expect(await finder.find('paris', USER)).toEqual({ status: 'limit' });
  });

  it.each([
    ['both services out of allowance', json({ code: 'IMAGE_QUOTA_EXHAUSTED' }, 503)],
    ['both services failed', json({ code: 'IMAGE_UNAVAILABLE' }, 503)],
    ['an unexpected status', new Response('oops', { status: 500 })],
    ['an unreadable answer', new Response('<html>', { status: 200 })],
    ['an answer of the wrong shape', json({ status: 'ok', source: 'api', images: [{ nope: 1 }] })],
    ['a network failure', new Error('connect ECONNREFUSED')],
  ])(
    'answers "unavailable" for %s, never throws and never logs the subject',
    async (_name, answer) => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const { finder } = finderAnswering(answer);
      expect(await finder.find('secret subject', USER)).toEqual({ status: 'unavailable' });
      const logged = warn.mock.calls.map((call) => String(call[0])).join('\n');
      warn.mockRestore();
      expect(logged).not.toContain('secret subject');
      expect(logged).not.toContain(USER);
    },
  );
});

describe('HttpImageFinder.content', () => {
  const address = 'https://images.unsplash.com/photo-1?w=1080';

  it('asks media-svc for the bytes of a photo address and returns them with their type', async () => {
    const { finder, requests } = finderAnswering(
      new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } }),
    );
    const outcome = await finder.content(address);
    expect(outcome).toMatchObject({ status: 'ok', mime: 'image/png' });
    expect(outcome.status === 'ok' && [...outcome.data]).toEqual([...PNG]);
    const url = new URL(String(requests[0]?.url));
    expect(url.pathname).toBe('/images/content');
    expect(url.searchParams.get('url')).toBe(address);
  });

  it('answers "gone" for 404 and "unavailable" for anything else', async () => {
    expect(
      await finderAnswering(json({ code: 'IMAGE_GONE' }, 404)).finder.content(address),
    ).toEqual({
      status: 'gone',
    });
    for (const answer of [
      json({ code: 'IMAGE_UNAVAILABLE' }, 502),
      json({ code: 'VALIDATION_FAILED' }, 400),
      new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } }),
      new Error('socket hang up'),
    ]) {
      expect(await finderAnswering(answer).finder.content(address)).toEqual({
        status: 'unavailable',
      });
    }
  });
});

describe('HttpImageFinder.report', () => {
  const reportUrl = 'https://api.unsplash.com/photos/a1B2c3/download';

  it('posts the report address to media-svc', async () => {
    const { finder, requests } = finderAnswering(new Response(null, { status: 204 }));
    await finder.report(reportUrl);
    expect(requests[0]?.method).toBe('POST');
    expect(new URL(String(requests[0]?.url)).pathname).toBe('/images/report');
    expect(JSON.parse(String(requests[0]?.body))).toEqual({ reportUrl });
  });

  it('never throws, whatever media-svc does', async () => {
    await expect(
      finderAnswering(new Error('down')).finder.report(reportUrl),
    ).resolves.toBeUndefined();
    await expect(
      finderAnswering(new Response('no', { status: 400 })).finder.report(reportUrl),
    ).resolves.toBeUndefined();
  });
});
