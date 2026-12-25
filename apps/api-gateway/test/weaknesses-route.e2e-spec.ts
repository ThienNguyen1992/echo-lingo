import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { USER_ID_HEADER } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// T009 (feature 014): /api/weaknesses/* reaches conversation-svc as /weaknesses/* with the
// verified learner id, and a signed-out request never reaches it.

interface Captured {
  method: string;
  url: string;
  userId: string | undefined;
}

describe('weaknesses route through the gateway (T009)', () => {
  let app: INestApplication;
  let upstream: Server;
  const captured: Captured[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      captured.push({
        method: req.method ?? '',
        url: req.url ?? '',
        userId: req.headers[USER_ID_HEADER] as string | undefined,
      });
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(process.env, gatewayTestEnv({ CONVERSATION_SVC_URL: url }));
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
    captured.length = 0;
  });

  it('refuses a signed-out request before it reaches conversation-svc', async () => {
    await request(app.getHttpServer()).get('/api/weaknesses').expect(401);
    expect(captured).toEqual([]);
  });

  it('forwards the list and the practice routes with the verified learner id', async () => {
    const learnerId = randomUUID();
    const auth = await bearer(learnerId);
    await request(app.getHttpServer())
      .get('/api/weaknesses')
      .set('authorization', auth)
      .set(USER_ID_HEADER, 'spoofed-user-id')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/weaknesses/practice/preview')
      .set('authorization', auth)
      .expect(200);
    expect(captured).toEqual([
      { method: 'GET', url: '/weaknesses', userId: learnerId },
      { method: 'GET', url: '/weaknesses/practice/preview', userId: learnerId },
    ]);
  });
});
