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

// FB-16 (feature 010): `/api/users/me/progress?days=7|30` forwards only verified `x-user-id` to
// user-svc (never client-supplied ids), passes 200/400 cleanly, and refuses missing tokens (401).
describe('/api/users/me/progress', () => {
  let app: INestApplication;
  let upstream: Server;
  const seen: { method?: string; url?: string; userId?: string | string[] }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
      seen.push({ method: req.method, url: req.url, userId: req.headers['x-user-id'] });
      const query = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams;
      const days = query.get('days');
      if (days !== null && days !== '7' && days !== '30') {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ code: 'VALIDATION_FAILED', message: 'days must be 7 or 30' }));
        return;
      }
      const userId = req.headers['x-user-id'];
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          days: Number(days ?? '7'),
          streak: userId === '11111111-1111-4111-8111-111111111111' ? 3 : 0,
          totalMinutes: 12.5,
          totalSessions: 2,
          wpmAvg: 115,
          pronunciationAvg: 84,
          series: [],
        }),
      );
    });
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

  it('rejects unauthenticated callers with 401 without calling user-svc', async () => {
    await request(app.getHttpServer()).get('/api/users/me/progress?days=7').expect(401);
    expect(seen).toEqual([]);
  });

  it('forwards ?days=7 and ?days=30 with the verified token userId and strips spoofed x-user-id', async () => {
    const learnerA = '11111111-1111-4111-8111-111111111111';
    const learnerB = randomUUID();

    const res7 = await request(app.getHttpServer())
      .get('/api/users/me/progress?days=7')
      .set('authorization', await bearer(learnerA))
      .set('x-user-id', learnerB)
      .expect(200);
    expect(res7.body).toMatchObject({ days: 7, streak: 3 });

    const res30 = await request(app.getHttpServer())
      .get('/api/users/me/progress?days=30')
      .set('authorization', await bearer(learnerB))
      .set('x-user-id', learnerA)
      .expect(200);
    expect(res30.body).toMatchObject({ days: 30, streak: 0 });

    expect(seen).toEqual([
      { method: 'GET', url: '/users/me/progress?days=7', userId: learnerA },
      { method: 'GET', url: '/users/me/progress?days=30', userId: learnerB },
    ]);
  });

  it('preserves 400 from user-svc when days is not 7 or 30', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/users/me/progress?days=14')
      .set('authorization', await bearer(randomUUID()))
      .expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
