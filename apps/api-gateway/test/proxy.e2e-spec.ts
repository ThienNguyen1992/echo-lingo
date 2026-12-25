import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ErrorResponse } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PROXY_OPTIONS } from '../src/routing/proxy.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

interface Seen {
  method?: string;
  url?: string;
  headers: IncomingMessage['headers'];
  body: string;
}

/** Upstream that echoes what it received. */
function echoServer(seen: Seen[]) {
  return createServer((req: IncomingMessage, res: ServerResponse) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      // user-svc sets the refresh cookie on /auth/* answers (feature 002).
      const cookie = req.url?.startsWith('/auth/')
        ? { 'set-cookie': 'el_rt=rotated; Max-Age=604800; Path=/api/auth; HttpOnly; SameSite=Lax' }
        : {};
      res.writeHead(200, { 'content-type': 'application/json', ...cookie });
      res.end(JSON.stringify({ upstream: true }));
    });
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('api-gateway proxy (contracts/routing-and-logging.md)', () => {
  let app: INestApplication;
  const seen: Seen[] = [];
  const servers: Server[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    const echo = echoServer(seen);
    const hanging = createServer(() => undefined);
    servers.push(echo, hanging);
    const echoUrl = await listen(echo);
    Object.assign(
      process.env,
      gatewayTestEnv({
        USER_SVC_URL: echoUrl,
        MEDIA_SVC_URL: echoUrl,
        SPEECH_SVC_URL: echoUrl,
        CONVERSATION_SVC_URL: await listen(hanging),
        PRONUNCIATION_SVC_URL: 'http://127.0.0.1:9', // nothing listens: connection refused
        RATE_LIMIT_PER_MINUTE: '1000',
      }),
    );
    const moduleRef = await withMemoryRateLimit(Test.createTestingModule({ imports: [AppModule] }))
      .overrideProvider(PROXY_OPTIONS)
      .useValue({ timeoutMs: 500, sessionStartTimeoutMs: 500, practiceStartTimeoutMs: 500 })
      .compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    for (const server of servers) server.closeAllConnections();
    await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
    process.env = savedEnv;
  });

  beforeEach(() => {
    seen.length = 0;
  });

  it('strips the media prefix, keeps the query, replaces x-user-id and forwards x-request-id', async () => {
    const learner = randomUUID();
    const res = await request(app.getHttpServer())
      .get('/api/media/avatars/abc?size=small')
      .set('authorization', await bearer(learner))
      .set('x-request-id', 'proxy-test-0001')
      .set('x-user-id', 'someone-else')
      .expect(200);
    expect(res.body).toEqual({ upstream: true });
    expect(res.headers['x-request-id']).toBe('proxy-test-0001');
    expect(seen[0]?.url).toBe('/avatars/abc?size=small');
    expect(seen[0]?.headers['x-request-id']).toBe('proxy-test-0001');
    expect(seen[0]?.headers['x-user-id']).toBe(learner);
  });

  it('keeps the resource name for user-svc routes and forwards the body (SD-27)', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('content-type', 'application/json')
      .send({ email: 'an@example.com' })
      .expect(200);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/auth/login' });
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ email: 'an@example.com' });
  });

  it('forwards Cookie and Origin to /api/auth/* and returns Set-Cookie unchanged (T029)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('cookie', 'el_rt=current-token; other=1')
      .set('origin', 'http://localhost:3000')
      .expect(200);
    expect(seen[0]?.url).toBe('/auth/refresh');
    expect(seen[0]?.headers.cookie).toBe('el_rt=current-token; other=1');
    expect(seen[0]?.headers.origin).toBe('http://localhost:3000');
    // Path stays /api/auth (the browser-visible path), domain is not rewritten.
    expect(res.headers['set-cookie']).toEqual([
      'el_rt=rotated; Max-Age=604800; Path=/api/auth; HttpOnly; SameSite=Lax',
    ]);
  });

  it('maps only /api/speech/tts to speech-svc /tts', async () => {
    const authorization = await bearer();
    await request(app.getHttpServer())
      .post('/api/speech/tts')
      .set('authorization', authorization)
      .send('{}')
      .expect(200);
    expect(seen[0]?.url).toBe('/tts');
    await request(app.getHttpServer())
      .post('/api/speech/stt')
      .set('authorization', authorization)
      .expect(404);
  });

  it('generates a request id when the client sends none and forwards it', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('authorization', await bearer())
      .expect(200);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(seen[0]?.headers['x-request-id']).toBe(res.headers['x-request-id']);
  });

  it('answers 503 UPSTREAM_UNAVAILABLE when the service cannot be reached', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/pronunciation/practice/categories')
      .set('authorization', await bearer())
      .set('x-request-id', 'proxy-test-0503')
      .expect(503);
    expect(ErrorResponse.parse(res.body)).toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      requestId: 'proxy-test-0503',
    });
  });

  it('answers 504 UPSTREAM_TIMEOUT when the service is too slow', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/topics')
      .set('authorization', await bearer())
      .set('x-request-id', 'proxy-test-0504')
      .expect(504);
    expect(ErrorResponse.parse(res.body)).toMatchObject({
      code: 'UPSTREAM_TIMEOUT',
      requestId: 'proxy-test-0504',
    });
  });

  it('answers 404 NOT_FOUND for an unknown /api path', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/nothing-here')
      .set('authorization', await bearer())
      .expect(404);
    expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
  });

  it('sets the helmet security headers', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
