import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ErrorResponse } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// T052 (feature 006, US5, FR-003): the video search and its usage figures are for
// conversation-svc only; the browser gets 404 and nothing reaches media-svc or conversation-svc.

describe('media routes through the gateway (T052)', () => {
  let app: INestApplication;
  let upstream: Server;
  const reached: string[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      reached.push(`${req.method} ${req.url}`);
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"upstream":true}');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({
        MEDIA_SVC_URL: url,
        CONVERSATION_SVC_URL: url,
        RATE_LIMIT_PER_MINUTE: '1000',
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
    reached.length = 0;
  });

  const token = () => bearer(randomUUID());

  it.each([
    ['GET', '/api/media/videos/search?q=pho&level=B1'],
    ['GET', '/api/media/videos/usage'],
    ['GET', '/api/media/videos'],
    ['POST', '/api/media/videos/search'],
    ['POST', `/api/sessions/${randomUUID()}/turns`],
    ['POST', `/api/sessions/${randomUUID()}/video-follow-ups`],
  ])('answers 404 to %s %s without reaching a service', async (method, path) => {
    const call =
      method === 'GET'
        ? request(app.getHttpServer()).get(path)
        : request(app.getHttpServer()).post(path);
    const res = await call.set('authorization', await token()).expect(404);
    expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    expect(reached).toEqual([]);
  });

  it('still forwards the other media paths, with the prefix stripped', async () => {
    await request(app.getHttpServer())
      .get('/api/media/avatars/abc')
      .set('authorization', await token())
      .expect(200);
    expect(reached).toEqual(['GET /avatars/abc']);
  });

  it('asks for a sign-in first, like every other route, and reaches no service', async () => {
    await request(app.getHttpServer()).get('/api/media/videos/usage').expect(401);
    expect(reached).toEqual([]);
  });
});
