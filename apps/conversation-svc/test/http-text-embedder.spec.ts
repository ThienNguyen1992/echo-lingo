import { HttpTimeoutError } from '@echo-lingo/nest-common';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { FakeTextEmbedder } from '../src/memory/fake-text-embedder';
import { HttpTextEmbedder } from '../src/memory/http-text-embedder';
import { EMBEDDING_DIMENSIONS } from '../src/memory/text-embedder';

// T017 (feature 016): vectors come from speech-svc, and failing to get them never throws.

const VECTOR = new Array<number>(EMBEDDING_DIMENSIONS).fill(0.5);
const SECRET = 'my grandmother lives in Hue';

function embedderAnswering(answer: () => Promise<Response>) {
  const requests: HttpRequest[] = [];
  const http: HttpClient = {
    send: (request) => {
      requests.push(request);
      return answer();
    },
  };
  return {
    embedder: new HttpTextEmbedder(http, { SPEECH_SVC_URL: 'http://speech:8001' }),
    requests,
  };
}

const ok = (body: unknown) => () => Promise.resolve(Response.json(body));

describe('HttpTextEmbedder', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it("asks once, with the caller's time limit, and gives the vectors in order", async () => {
    const { embedder, requests } = embedderAnswering(ok({ vectors: [VECTOR, VECTOR] }));
    await expect(embedder.embed(['a', 'b'], { timeoutMs: 300 })).resolves.toEqual([VECTOR, VECTOR]);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: 'POST', timeoutMs: 300, retry: false });
    expect(String(requests[0]?.url)).toBe('http://speech:8001/embeddings');
    expect(requests[0]?.body).toBe('{"texts":["a","b"]}');
  });

  it.each([
    ['too slow', () => Promise.reject(new HttpTimeoutError(300))],
    ['loading (503)', () => Promise.resolve(new Response('{}', { status: 503 }))],
    ['refusing the text (422)', () => Promise.resolve(new Response('{}', { status: 422 }))],
    ['answering vectors of another length', ok({ vectors: [[1, 2]] })],
    ['answering too few vectors', ok({ vectors: [] })],
    ['not answering JSON', () => Promise.resolve(new Response('<html>'))],
  ])('gives null when speech-svc is %s, and logs no text', async (_name, answer) => {
    const { embedder } = embedderAnswering(answer);
    await expect(embedder.embed([SECRET], { timeoutMs: 300 })).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('grandmother');
  });

  it('stops calling speech-svc while it keeps failing', async () => {
    const { embedder, requests } = embedderAnswering(() =>
      Promise.resolve(new Response('{}', { status: 503 })),
    );
    for (let i = 0; i < 8; i++) await embedder.embed(['a'], { timeoutMs: 300 });
    expect(requests).toHaveLength(5);
  });
});

describe('FakeTextEmbedder', () => {
  it('gives texts that share words closer vectors of length 1', async () => {
    const vectors = await new FakeTextEmbedder().embed(['I play football', 'football game', 'tea']);
    const dot = (a: number[] = [], b: number[] = []) =>
      a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
    const [play, game, tea] = vectors ?? [];
    expect(dot(play, play)).toBeCloseTo(1);
    expect(dot(play, game)).toBeGreaterThan(dot(play, tea));
  });
});
