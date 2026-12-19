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

// T070, T073 (feature 007, US6, FR-032): the image search, content, report and usage routes are
// for conversation-svc only; a browser gets 404 with a valid token (401 without one) and nothing
// reaches media-svc.

describe('media image routes through the gateway (T070, T073)', () => {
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

  const imageRoutes: Array<[string, string]> = [
    ['GET', '/api/media/images/search?q=paris'],
    ['GET', '/api/media/images/content?url=https%3A%2F%2Fimages.unsplash.com%2Fa'],
    ['POST', '/api/media/images/report'],
    ['GET', '/api/media/images/usage'],
    ['GET', '/api/media/images'],
    ['POST', '/api/media/images/search'],
  ];

  it.each(imageRoutes)(
    'answers 404 to %s %s with a valid token without reaching media-svc',
    async (method, path) => {
      const call =
        method === 'GET'
          ? request(app.getHttpServer()).get(path)
          : request(app.getHttpServer()).post(path);
      const res = await call.set('authorization', await token()).expect(404);
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
      expect(reached).toEqual([]);
    },
  );

  it.each(imageRoutes)(
    'answers 401 to %s %s without a token and reaches no service',
    async (method, path) => {
      const call =
        method === 'GET'
          ? request(app.getHttpServer()).get(path)
          : request(app.getHttpServer()).post(path);
      await call.expect(401);
      expect(reached).toEqual([]);
    },
  );

  it('still forwards allowed media paths, with the prefix stripped', async () => {
    await request(app.getHttpServer())
      .get('/api/media/avatars/abc')
      .set('authorization', await token())
      .expect(200);
    expect(reached).toEqual(['GET /avatars/abc']);
  });
});
