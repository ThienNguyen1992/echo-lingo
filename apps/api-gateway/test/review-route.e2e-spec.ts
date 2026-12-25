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

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function replyQueue(parsed: URL, res: ServerResponse): void {
  const raw = parsed.searchParams.get('limit');
  const limit = raw === null ? 20 : Number(raw);
  const valid = Number.isInteger(limit) && limit >= 1 && limit <= 20;
  sendJson(res, valid ? 200 : 400, valid ? { cards: [] } : { code: 'VALIDATION_FAILED' });
}

function handleUpstream(
  req: IncomingMessage,
  res: ServerResponse,
  seen: { method?: string; url?: string; userId?: string | string[] }[],
): void {
  seen.push({ method: req.method, url: req.url, userId: req.headers['x-user-id'] });
  const parsed = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (parsed.pathname === '/review/summary') {
    sendJson(res, 200, {
      dueNow: 2,
      newAvailable: 5,
      total: 7,
      reviewedToday: 1,
      retention30d: 1,
      nextDue: null,
    });
    return;
  }
  if (parsed.pathname === '/review/queue') {
    replyQueue(parsed, res);
    return;
  }
  if (req.method === 'POST') {
    sendJson(res, 409, { code: 'CARD_CHANGED', message: 'stale expectedReps' });
    return;
  }
  if (req.method === 'DELETE') {
    res.writeHead(204);
    res.end();
    return;
  }
  sendJson(res, 404, { code: 'NOT_FOUND', message: 'missing' });
}

// T011 (feature 011): `/api/review/*` forwards to user-svc `/review/*` with only the verified
// token userId in `x-user-id` (never a client-spoofed header), preserving 200/204/400/409/404.
describe('/api/review/* gateway route (T011)', () => {
  let app: INestApplication;
  let upstream: Server;
  const seen: { method?: string; url?: string; userId?: string | string[] }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => handleUpstream(req, res, seen));
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(process.env, gatewayTestEnv({ USER_SVC_URL: url }));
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

  it('rejects unauthenticated requests with 401 without calling user-svc', async () => {
    await request(app.getHttpServer()).get('/api/review/summary').expect(401);
    await request(app.getHttpServer()).get('/api/review/queue').expect(401);
    expect(seen).toEqual([]);
  });

  it('forwards summary, queue, rating, and delete to /review/* with verified x-user-id', async () => {
    const learner = randomUUID();
    const spoofed = randomUUID();
    const cardId = randomUUID();
    const auth = await bearer(learner);

    const summary = await request(app.getHttpServer())
      .get('/api/review/summary')
      .set('authorization', auth)
      .set('x-user-id', spoofed)
      .expect(200);
    expect(summary.body).toMatchObject({ dueNow: 2, newAvailable: 5, total: 7 });

    await request(app.getHttpServer())
      .get('/api/review/queue?limit=10')
      .set('authorization', auth)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/review/queue?limit=99')
      .set('authorization', auth)
      .expect(400);

    const rated = await request(app.getHttpServer())
      .post(`/api/review/cards/${cardId}/rating`)
      .set('authorization', auth)
      .send({ rating: 3, expectedReps: 0, matched: true })
      .expect(409);
    expect(rated.body).toMatchObject({ code: 'CARD_CHANGED' });

    await request(app.getHttpServer())
      .delete(`/api/review/cards/${cardId}`)
      .set('authorization', auth)
      .expect(204);

    expect(seen).toEqual([
      { method: 'GET', url: '/review/summary', userId: learner },
      { method: 'GET', url: '/review/queue?limit=10', userId: learner },
      { method: 'GET', url: '/review/queue?limit=99', userId: learner },
      { method: 'POST', url: `/review/cards/${cardId}/rating`, userId: learner },
      { method: 'DELETE', url: `/review/cards/${cardId}`, userId: learner },
    ]);
  });
});
