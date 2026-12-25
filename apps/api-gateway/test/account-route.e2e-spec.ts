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

// T010 (feature 015, US4): DELETE /api/users/me reaches user-svc with its JSON body and the
// verified learner id; the 204 and the cleared cookie come back unchanged; wrong guesses are limited.

interface Captured {
  method: string;
  url: string;
  userId: string | undefined;
  body: string;
}

describe('DELETE /api/users/me through the gateway (T010)', () => {
  let app: INestApplication;
  let upstream: Server;
  const captured: Captured[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        captured.push({
          method: req.method ?? '',
          url: req.url ?? '',
          userId: req.headers[USER_ID_HEADER] as string | undefined,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res
          .writeHead(204, {
            'set-cookie': 'el_rt=; Path=/api/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly',
          })
          .end();
      });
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

  it('forwards the JSON body and the verified learner id, and returns 204 with the cleared cookie', async () => {
    const learner = randomUUID();
    captured.length = 0;

    const res = await request(app.getHttpServer())
      .delete('/api/users/me')
      .set('authorization', await bearer(learner))
      .set('x-user-id', randomUUID())
      .send({ password: 'mat-khau-bi-mat-123' })
      .expect(204);

    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({ method: 'DELETE', url: '/users/me', userId: learner });
    expect(JSON.parse(captured[0]?.body ?? '{}')).toEqual({ password: 'mat-khau-bi-mat-123' });
    expect(String(res.headers['set-cookie'])).toContain('el_rt=;');
  });

  it('needs a token', async () => {
    await request(app.getHttpServer()).delete('/api/users/me').send({ password: 'x' }).expect(401);
  });

  it('limits the sixth attempt of a minute from one address to 429, apart from the other limits', async () => {
    const authorization = await bearer(randomUUID());
    const hit = () =>
      request(app.getHttpServer())
        .delete('/api/users/me')
        .set('authorization', authorization)
        .set('x-forwarded-for', '203.0.113.77')
        .send({ password: 'sai' });
    // The first test already used up one attempt of this address, so 4 more are allowed.
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) statuses.push((await hit()).status);

    // Two earlier calls of this file already counted: 3 more pass, the rest are refused.
    expect(statuses).toEqual([204, 204, 204, 429, 429, 429]);
    // Another route is counted apart: the general limit (1000 a minute) is far away.
    await request(app.getHttpServer())
      .get('/api/users/me')
      .set('authorization', authorization)
      .expect(204);
  });
});
