import { CorrelatingHttpClient } from '../src/http/correlating.http-client';
import type { HttpClient, HttpRequest } from '../src/http/http-client';
import { HttpTimeoutError } from '../src/http/http-client';
import { RetryingHttpClient } from '../src/http/retrying.http-client';
import { TimeoutHttpClient } from '../src/http/timeout.http-client';

/** Fake client answering from a script of statuses ('net' = network error). */
function scripted(steps: (number | 'net')[]) {
  const calls: HttpRequest[] = [];
  const client: HttpClient = {
    async send(req) {
      calls.push(req);
      const step = steps[Math.min(calls.length - 1, steps.length - 1)];
      if (step === 'net') throw new TypeError('fetch failed');
      return new Response(null, { status: step });
    },
  };
  return { client, calls };
}

const noDelay = { delaysMs: [0, 0] };

describe('TimeoutHttpClient', () => {
  it('aborts a call that is slower than the timeout', async () => {
    const slow: HttpClient = {
      send: (req) =>
        new Promise((_resolve, reject) =>
          req.signal?.addEventListener('abort', () => reject(req.signal?.reason)),
        ),
    };
    await expect(
      new TimeoutHttpClient(slow, 30).send({ method: 'GET', url: 'http://x/a' }),
    ).rejects.toBeInstanceOf(HttpTimeoutError);
  });

  it('lets one call set its own deadline (speech recognition is slower than a profile read)', async () => {
    const slow: HttpClient = {
      send: (req) =>
        new Promise((_resolve, reject) =>
          req.signal?.addEventListener('abort', () => reject(req.signal?.reason)),
        ),
    };
    const started = Date.now();
    const error = await new TimeoutHttpClient(slow, 5000)
      .send({ method: 'POST', url: 'http://x/a', timeoutMs: 30 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpTimeoutError);
    expect((error as HttpTimeoutError).timeoutMs).toBe(30);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('passes a fast answer through', async () => {
    const { client } = scripted([200]);
    const res = await new TimeoutHttpClient(client, 1000).send({ method: 'GET', url: 'http://x' });
    expect(res.status).toBe(200);
  });
});

describe('RetryingHttpClient', () => {
  it('retries an idempotent GET on 503 and stops at the first success', async () => {
    const { client, calls } = scripted([503, 'net', 200]);
    const res = await new RetryingHttpClient(client, noDelay).send({
      method: 'GET',
      url: 'http://x',
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(3);
  });

  it('gives up after 2 retries (3 attempts) and returns the last answer', async () => {
    const { client, calls } = scripted([502, 503, 504, 200]);
    const res = await new RetryingHttpClient(client, noDelay).send({
      method: 'GET',
      url: 'http://x',
    });
    expect(res.status).toBe(504);
    expect(calls).toHaveLength(3);
  });

  it('never retries a POST unless it is marked idempotent', async () => {
    const plain = scripted([503, 200]);
    await new RetryingHttpClient(plain.client, noDelay).send({ method: 'POST', url: 'http://x' });
    expect(plain.calls).toHaveLength(1);

    const marked = scripted([503, 200]);
    const res = await new RetryingHttpClient(marked.client, noDelay).send({
      method: 'POST',
      url: 'http://x',
      idempotent: true,
    });
    expect(res.status).toBe(200);
    expect(marked.calls).toHaveLength(2);
  });

  it('does not retry client errors or timeouts', async () => {
    const notFound = scripted([404, 200]);
    await new RetryingHttpClient(notFound.client, noDelay).send({ method: 'GET', url: 'http://x' });
    expect(notFound.calls).toHaveLength(1);

    let attempts = 0;
    const timingOut: HttpClient = {
      async send() {
        attempts++;
        throw new HttpTimeoutError(10);
      },
    };
    await expect(
      new RetryingHttpClient(timingOut, noDelay).send({ method: 'GET', url: 'http://x' }),
    ).rejects.toBeInstanceOf(HttpTimeoutError);
    expect(attempts).toBe(1);
  });

  it('can be switched off per call', async () => {
    const { client, calls } = scripted([503, 200]);
    await new RetryingHttpClient(client, noDelay).send({
      method: 'GET',
      url: 'http://x',
      retry: false,
    });
    expect(calls).toHaveLength(1);
  });
});

describe('CorrelatingHttpClient', () => {
  it('forwards the current request id as x-request-id', async () => {
    const { client, calls } = scripted([200]);
    await new CorrelatingHttpClient(client, () => 'trace-id-0001').send({
      method: 'GET',
      url: 'http://x',
      headers: { accept: 'application/json' },
    });
    expect(calls[0]?.headers).toEqual({
      accept: 'application/json',
      'x-request-id': 'trace-id-0001',
    });
  });

  it('sends no header outside a request', async () => {
    const { client, calls } = scripted([200]);
    await new CorrelatingHttpClient(client, () => undefined).send({
      method: 'GET',
      url: 'http://x',
    });
    expect(calls[0]?.headers?.['x-request-id']).toBeUndefined();
  });
});
