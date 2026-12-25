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

  it('passes the unavailable body and its tries left through unchanged', async () => {
    const sessionId = randomUUID();
    nextStatus = 200;
    nextBody = { sessionId, status: 'unavailable', retriesLeft: 2 };
    const res = await request(app.getHttpServer())
      .get(`/api/sessions/${sessionId}/report`)
      .set('authorization', await bearer(randomUUID()))
      .expect(200);
    expect(res.body).toEqual(nextBody);
  });

  describe('POST /api/sessions/:id/report/retry (feature 010)', () => {
    it('needs a token and calls nothing upstream without one', async () => {
      await request(app.getHttpServer())
        .post(`/api/sessions/${randomUUID()}/report/retry`)
        .expect(401);
      expect(seen).toEqual([]);
    });

    it('forwards the learner id and passes 202, 404, 409 and 429 through', async () => {
      const userId = randomUUID();
      const sessionId = randomUUID();
      const auth = await bearer(userId);
      const retry = () =>
        request(app.getHttpServer())
          .post(`/api/sessions/${sessionId}/report/retry`)
          .set('authorization', auth);

      nextStatus = 202;
      nextBody = { sessionId, status: 'pending', retriesLeft: 2 };
      expect((await retry().expect(202)).body).toEqual(nextBody);
      expect(seen[0]).toEqual({
        method: 'POST',
        url: `/sessions/${sessionId}/report/retry`,
        userId,
      });

      for (const [status, code] of [
        [404, 'NOT_FOUND'],
        [409, 'REPORT_NOT_RETRYABLE'],
        [429, 'REPORT_RETRY_LIMIT'],
      ] as const) {
        nextStatus = status;
        nextBody = { code, message: 'no', requestId: randomUUID() };
        expect((await retry().expect(status)).body).toMatchObject({ code });
      }
    });
  });
});
