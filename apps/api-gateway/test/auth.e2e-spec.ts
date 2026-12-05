import 'reflect-metadata';

import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders, Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ErrorResponse } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

/** One protected route per service (contracts/routing-and-logging.md). */
const PROTECTED = [
  '/api/users/me',
  '/api/topics',
  '/api/sessions/123',
  '/api/recordings/abc',
  '/api/media/videos/search?q=pho',
  '/api/speech/tts',
  '/api/pronunciation/practice/categories',
];

describe('api-gateway authentication (T033, contracts/auth-api.md)', () => {
  let app: INestApplication;
  let upstream: Server;
  const seen: { url?: string; headers: IncomingHttpHeaders }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      seen.push({ url: req.url, headers: req.headers });
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"upstream":true}');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({
        USER_SVC_URL: url,
        CONVERSATION_SVC_URL: url,
        MEDIA_SVC_URL: url,
        SPEECH_SVC_URL: url,
        PRONUNCIATION_SVC_URL: url,
        RATE_LIMIT_PER_MINUTE: '1000',
        HEALTH_TIMEOUT_MS: '200',
      }),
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

  async function expectUnauthenticated(path: string, authorization?: string) {
    const req = request(app.getHttpServer()).get(path).set('x-request-id', 'auth-test-0401');
    const res = await (authorization ? req.set('authorization', authorization) : req).expect(401);
    expect(ErrorResponse.parse(res.body)).toMatchObject({
      code: 'UNAUTHENTICATED',
      requestId: 'auth-test-0401',
    });
    expect(res.headers['www-authenticate']).toBe('Bearer');
  }

  it.each(PROTECTED)('%s → 401 UNAUTHENTICATED without a token', async (path) => {
    await expectUnauthenticated(path);
    expect(seen).toHaveLength(0);
  });

  it('401 for a malformed, forged, expired or foreign token', async () => {
    const otherKey = generateKeyPairSync('ed25519').privateKey;
    const bad = [
      'Bearer not-a-jwt',
      `Basic ${Buffer.from('a:b').toString('base64')}`,
      `Bearer ${await signTestToken({ key: otherKey })}`,
      `Bearer ${await signTestToken({ expiresIn: -1 })}`,
      `Bearer ${await signTestToken({ issuer: 'someone-else' })}`,
      `Bearer ${await signTestToken({ audience: 'other-app' })}`,
      `Bearer ${await signTestToken({ sub: 'not-a-uuid' })}`,
    ];
    for (const authorization of bad) await expectUnauthenticated('/api/users/me', authorization);
    expect(seen).toHaveLength(0);
  });

  it('forwards a valid token and sets x-user-id from its sub, ignoring the client value', async () => {
    const learner = randomUUID();
    await request(app.getHttpServer())
      .get('/api/users/me')
      .set('authorization', await bearer(learner))
      .set('x-user-id', randomUUID())
      .expect(200);
    expect(seen[0]?.url).toBe('/users/me');
    expect(seen[0]?.headers['x-user-id']).toBe(learner);
  });

  it('keeps /api/health, /api/auth/* and CORS preflights public, without any x-user-id', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .set('x-user-id', randomUUID())
      .expect(200);
    const register = seen.find((r) => r.url === '/auth/register');
    expect(register).toBeDefined();
    expect(register?.headers['x-user-id']).toBeUndefined();
    await request(app.getHttpServer())
      .options('/api/users/me')
      .set('origin', 'http://localhost:3000')
      .set('access-control-request-method', 'GET')
      .expect(204);
  });

  it('6th login in a minute from one client → 429 RATE_LIMITED (FR-018)', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 5; i++) await request(server).post('/api/auth/login').expect(200);
    const res = await request(server).post('/api/auth/login').expect(429);
    expect(ErrorResponse.parse(res.body).code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    // The stricter limit is per route: other auth routes still answer.
    await request(server).post('/api/auth/refresh').expect(200);
  });
});
