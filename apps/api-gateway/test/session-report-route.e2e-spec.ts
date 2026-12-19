import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// FB-10 (feature 010): `/api/sessions/:id/report` reaches conversation-svc only for an authenticated
// learner and passes upstream 200/202/404/409 responses cleanly; unauthenticated calls get 401.
describe('/api/sessions/:id/report', () => {
  let app: INestApplication;
  let upstream: Server;
  let nextStatus = 200;
  let nextBody: unknown = { status: 'ready' };
  const seen: { method?: string; url?: string; userId?: string | string[] }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
      seen.push({ method: req.method, url: req.url, userId: req.headers['x-user-id'] });
      res.writeHead(nextStatus, { 'content-type': 'application/json' });
      res.end(JSON.stringify(nextBody));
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
    seen.length = 0;
  });

  it('rejects missing tokens with 401 without calling conversation-svc', async () => {
    await request(app.getHttpServer()).get(`/api/sessions/${randomUUID()}/report`).expect(401);
    expect(seen).toEqual([]);
  });

  it('forwards valid tokens with x-user-id and preserves 200/202/404/409 responses', async () => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    const auth = await bearer(userId);

    nextStatus = 202;
    nextBody = { sessionId, status: 'pending' };
    const resPending = await request(app.getHttpServer())
      .get(`/api/sessions/${sessionId}/report`)
      .set('authorization', auth)
      .expect(202);
    expect(resPending.body).toEqual(nextBody);

    nextStatus = 200;
    nextBody = { sessionId, status: 'ready', summary: 'Tot!' };
    const resReady = await request(app.getHttpServer())
      .get(`/api/sessions/${sessionId}/report`)
      .set('authorization', auth)
      .expect(200);
    expect(resReady.body).toEqual(nextBody);

    nextStatus = 409;
    nextBody = { code: 'SESSION_NOT_ENDED', message: 'open', requestId: randomUUID() };
    await request(app.getHttpServer())
      .get(`/api/sessions/${sessionId}/report`)
      .set('authorization', auth)
      .expect(409);

    nextStatus = 404;
    nextBody = { code: 'NOT_FOUND', message: 'missing', requestId: randomUUID() };
    await request(app.getHttpServer())
      .get(`/api/sessions/${sessionId}/report`)
      .set('authorization', auth)
      .expect(404);

    expect(seen[0]).toEqual({ method: 'GET', url: `/sessions/${sessionId}/report`, userId });
  });
});
