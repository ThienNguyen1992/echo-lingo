import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { ASSESS_MAX_BODY_BYTES, isOversizedAssess } from '../src/routing/proxy.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// T031 (feature 008, US1): the practice content and the scoring call reach pronunciation-svc for a
// signed-in learner; a recording over 10 MB is refused at the gateway and scoring has its own limit.

describe('/api/pronunciation', () => {
  let app: INestApplication;
  let upstream: Server;
  const seen: { method?: string; url?: string; userId?: string | string[]; bytes: number }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
      let bytes = 0;
      req.on('data', (chunk: Buffer) => (bytes += chunk.length));
      req.on('end', () => {
        seen.push({ method: req.method, url: req.url, userId: req.headers['x-user-id'], bytes });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ items: [] }));
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({ PRONUNCIATION_SVC_URL: url, RATE_LIMIT_PER_MINUTE: '1000' }),
    );
    const moduleRef = await withMemoryRateLimit(
      Test.createTestingModule({ imports: [AppModule] }),
    ).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    process.env = savedEnv;
  });

  beforeEach(() => {
    seen.length = 0;
  });

  it('routes the practice content to pronunciation-svc for a signed-in learner', async () => {
    const learner = randomUUID();
    await request(app.getHttpServer())
      .get('/api/pronunciation/practice/categories')
      .set('authorization', await bearer(learner))
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/pronunciation/practice/sentences?category=th-sounds')
      .set('authorization', await bearer(learner))
      .expect(200);
    expect(seen.map((s) => `${s.method} ${s.url} ${s.userId}`)).toEqual([
      `GET /practice/categories ${learner}`,
      `GET /practice/sentences?category=th-sounds ${learner}`,
    ]);
  });

  it('forwards a recording with the verified user id and nothing from the client', async () => {
    const learner = randomUUID();
    await request(app.getHttpServer())
      .post('/api/pronunciation/assess')
      .set('authorization', await bearer(learner))
      .set('x-user-id', 'someone-else')
      .field('sentenceId', 'th-sounds-01')
      .attach('audio', Buffer.alloc(2048, 1), { filename: 'take.webm', contentType: 'audio/webm' })
      .expect(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/assess', userId: learner });
    expect(seen[0]?.bytes).toBeGreaterThan(2048);
  });

  it('forwards Say it again (assess/custom) with the verified user id and the sentence', async () => {
    const learner = randomUUID();
    await request(app.getHttpServer())
      .post('/api/pronunciation/assess/custom')
      .set('authorization', await bearer(learner))
      .set('x-user-id', 'someone-else')
      .field('text', 'Yesterday I went to the supermarket.')
      .attach('audio', Buffer.alloc(2048, 1), { filename: 'take.webm', contentType: 'audio/webm' })
      .expect(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/assess/custom', userId: learner });
    expect(seen[0]?.bytes).toBeGreaterThan(2048);
  });

  it('refuses Say it again without a token, and over the size cap before it reaches the service', async () => {
    await request(app.getHttpServer()).post('/api/pronunciation/assess/custom').expect(401);
    const res = await request(app.getHttpServer())
      .post('/api/pronunciation/assess/custom')
      .set('authorization', await bearer())
      .set('content-length', String(ASSESS_MAX_BODY_BYTES + 1))
      .set('content-type', 'multipart/form-data; boundary=x')
      .send('--x--')
      .expect(413);
    expect(res.body).toMatchObject({ code: 'AUDIO_TOO_LARGE' });
    expect(seen).toEqual([]);
  });

  it('refuses everything without a token, and never reaches pronunciation-svc', async () => {
    await request(app.getHttpServer()).get('/api/pronunciation/practice/categories').expect(401);
    await request(app.getHttpServer()).post('/api/pronunciation/assess').expect(401);
    expect(seen).toEqual([]);
  });

  it('refuses a recording over the size cap with 413 before it reaches the service', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/pronunciation/assess')
      .set('authorization', await bearer())
      .set('content-length', String(ASSESS_MAX_BODY_BYTES + 1))
      .set('content-type', 'multipart/form-data; boundary=x')
      .send('--x--')
      .expect(413);
    expect(res.body).toMatchObject({ code: 'AUDIO_TOO_LARGE' });
    expect(seen).toEqual([]);
  });

  it('caps only the scoring call, not the other routes', () => {
    const big = { 'content-length': String(ASSESS_MAX_BODY_BYTES + 1) };
    expect(isOversizedAssess('POST', '/api/pronunciation/assess', big)).toBe(true);
    expect(isOversizedAssess('POST', '/api/pronunciation/assess?x=1', big)).toBe(true);
    expect(isOversizedAssess('POST', '/api/pronunciation/assess', {})).toBe(false);
    expect(isOversizedAssess('POST', '/api/pronunciation/assess/custom', big)).toBe(true);
    expect(isOversizedAssess('GET', '/api/pronunciation/assess', big)).toBe(false);
    expect(isOversizedAssess('POST', '/api/pronunciation/practice/sentences', big)).toBe(false);
    expect(isOversizedAssess('POST', '/api/speech/tts', big)).toBe(false);
    const small = { 'content-length': String(ASSESS_MAX_BODY_BYTES) };
    expect(isOversizedAssess('POST', '/api/pronunciation/assess', small)).toBe(false);
  });

  it('limits scoring to 20 attempts a minute per client, apart from the general limit', async () => {
    const authorization = await bearer();
    const attempt = () =>
      request(app.getHttpServer())
        .post('/api/pronunciation/assess')
        .set('authorization', authorization)
        .field('sentenceId', 'th-sounds-01')
        .attach('audio', Buffer.alloc(64, 1), { filename: 'a.webm', contentType: 'audio/webm' });
    // Earlier tests of this file already counted a few attempts from the same client.
    let accepted = 0;
    let limited = await attempt();
    while (limited.status === 200) {
      accepted += 1;
      limited = await attempt();
    }
    expect(accepted).toBeGreaterThan(10);
    expect(accepted).toBeLessThan(20);
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({ code: 'RATE_LIMITED' });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    await request(app.getHttpServer())
      .get('/api/pronunciation/practice/categories')
      .set('authorization', authorization)
      .expect(200);
  });
});
