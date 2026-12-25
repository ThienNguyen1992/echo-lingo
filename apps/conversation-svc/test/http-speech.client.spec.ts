import { ApiException, HttpTimeoutError } from '@echo-lingo/nest-common';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { HttpSpeechClient } from '../src/speech/http-speech.client';

// T018 (feature 004): HttpSpeechClient talks to speech-svc (contracts/speech-api.md).

const CONFIG = {
  SPEECH_SVC_URL: 'http://speech-svc:8001',
  STT_TIMEOUT_MS: 20_000,
  TTS_TIMEOUT_MS: 10_000,
};
const STT_RESULT = {
  text: 'I went to the market',
  words: [{ word: 'I', start: 0.1, end: 0.2 }],
  confidence: 0.82,
  durationSec: 2.4,
};
const SECRET_TEXT = 'my secret sentence';

function clientAnswering(answer: (request: HttpRequest) => Promise<Response>) {
  const requests: HttpRequest[] = [];
  const http: HttpClient = {
    send: (request) => {
      requests.push(request);
      return answer(request);
    },
  };
  return { client: new HttpSpeechClient(http, CONFIG), requests };
}

const ok = (body: unknown) => () => Promise.resolve(Response.json(body));
const status = (code: number) => () => Promise.resolve(new Response('{}', { status: code }));
const code = async (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: unknown) => (error as ApiException).code,
  );

describe('HttpSpeechClient.transcribe', () => {
  it('posts the recording as multipart to /stt with the MIME type, one try, 20 s', async () => {
    const { client, requests } = clientAnswering(ok(STT_RESULT));
    const result = await client.transcribe(Buffer.from('opus-bytes'), 'audio/webm;codecs=opus');

    expect(result).toEqual(STT_RESULT);
    const [request] = requests;
    expect(request).toMatchObject({ method: 'POST', timeoutMs: 20_000, retry: false });
    expect(String(request?.url)).toBe('http://speech-svc:8001/stt');
    const file = (request?.body as FormData).get('audio') as File;
    expect(file.type).toBe('audio/webm;codecs=opus');
    expect(Buffer.from(await file.arrayBuffer()).toString()).toBe('opus-bytes');
  });

  it('passes an empty transcript through (no speech found)', async () => {
    const { client } = clientAnswering(ok({ ...STT_RESULT, text: '', words: [], confidence: 0 }));
    await expect(client.transcribe(Buffer.from('x'), 'audio/webm')).resolves.toMatchObject({
      text: '',
    });
  });

  it.each([
    [413, 'AUDIO_TOO_LARGE'],
    [422, 'AUDIO_INVALID'],
    [500, 'STT_UNAVAILABLE'],
    [503, 'STT_UNAVAILABLE'],
    [504, 'STT_UNAVAILABLE'],
    [404, 'STT_UNAVAILABLE'],
  ])('maps speech-svc status %i to %s', async (httpStatus, expected) => {
    const { client } = clientAnswering(status(httpStatus));
    await expect(code(client.transcribe(Buffer.from('x'), 'audio/webm'))).resolves.toBe(expected);
  });

  it.each([
    ['unreachable', () => Promise.reject(new TypeError('fetch failed'))],
    ['too slow', () => Promise.reject(new HttpTimeoutError(20_000))],
    ['an unexpected body', ok({ nope: true })],
    ['a body that is not JSON', () => Promise.resolve(new Response('<html>', { status: 200 }))],
  ])('answers STT_UNAVAILABLE (503) when speech-svc is %s', async (_name, answer) => {
    const { client } = clientAnswering(answer);
    const error = await client.transcribe(Buffer.from('x'), 'audio/webm').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiException);
    expect(error).toMatchObject({ code: 'STT_UNAVAILABLE', status: 503 });
  });
});

describe('HttpSpeechClient.synthesize', () => {
  const REQUEST = { text: SECRET_TEXT, voice: 'af_heart', speed: 'slow' } as const;

  it('posts JSON to /tts and returns the audio, its type and its length', async () => {
    const { client, requests } = clientAnswering(() =>
      Promise.resolve(
        new Response(Buffer.from('OggS-data'), {
          headers: { 'content-type': 'audio/ogg', 'x-audio-duration-ms': '1250' },
        }),
      ),
    );
    const speech = await client.synthesize(REQUEST);

    expect(speech).toEqual({
      audio: Buffer.from('OggS-data'),
      mime: 'audio/ogg',
      durationMs: 1250,
    });
    expect(requests[0]).toMatchObject({ method: 'POST', timeoutMs: 10_000, retry: false });
    expect(String(requests[0]?.url)).toBe('http://speech-svc:8001/tts');
    expect(JSON.parse(String(requests[0]?.body))).toEqual(REQUEST);
  });

  it.each([
    ['an error status', status(500)],
    ['a validation error', status(422)],
    ['unreachable', () => Promise.reject(new TypeError('fetch failed'))],
    ['too slow', () => Promise.reject(new HttpTimeoutError(10_000))],
  ])('gives no audio (null), not an error, when speech-svc is %s', async (_name, answer) => {
    const { client } = clientAnswering(answer);
    await expect(client.synthesize(REQUEST)).resolves.toBeNull();
  });

  it('drops the call quietly when the turn is stopped', async () => {
    const abort = new AbortController();
    const { client } = clientAnswering(() => {
      abort.abort();
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    });
    await expect(client.synthesize(REQUEST, { signal: abort.signal })).resolves.toBeNull();
  });
});

describe('HttpSpeechClient circuit breaker and logs', () => {
  it('fails fast after repeated outages instead of calling speech-svc again', async () => {
    const { client, requests } = clientAnswering(() => Promise.reject(new TypeError('down')));
    for (let i = 0; i < 6; i += 1) {
      await client.synthesize({ text: 'Hi', voice: 'af_heart', speed: 'normal' });
    }
    const before = requests.length;
    expect(before).toBeLessThanOrEqual(6);
    await expect(code(client.transcribe(Buffer.from('x'), 'audio/webm'))).resolves.toBe(
      'STT_UNAVAILABLE',
    );
    expect(requests).toHaveLength(before); // the open breaker answered without a call
  });

  it('does not count the learner’s bad audio (413/422) as an outage', async () => {
    const { client, requests } = clientAnswering(status(422));
    for (let i = 0; i < 8; i += 1) {
      await expect(code(client.transcribe(Buffer.from('x'), 'audio/webm'))).resolves.toBe(
        'AUDIO_INVALID',
      );
    }
    expect(requests).toHaveLength(8);
  });

  it('never writes the sentence to the logs (FR-028)', async () => {
    const lines: string[] = [];
    const spies = (['warn', 'error', 'log'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
        lines.push(String(args[0]));
      }),
    );
    const { client } = clientAnswering(() => Promise.reject(new TypeError(SECRET_TEXT)));
    await client.synthesize({ text: SECRET_TEXT, voice: 'af_heart', speed: 'normal' });
    spies.forEach((spy) => spy.mockRestore());
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(SECRET_TEXT);
  });
});

describe('HttpSpeechClient.voices', () => {
  it('lists the voices from GET /voices', async () => {
    const voices = [{ id: 'af_heart', name: 'Heart', gender: 'female' }];
    const { client, requests } = clientAnswering(ok(voices));
    await expect(client.voices()).resolves.toEqual(voices);
    expect(requests[0]).toMatchObject({ method: 'GET' });
  });

  it('answers 503 UPSTREAM_UNAVAILABLE when speech-svc fails', async () => {
    const { client } = clientAnswering(status(500));
    await expect(code(client.voices())).resolves.toBe('UPSTREAM_UNAVAILABLE');
  });
});
