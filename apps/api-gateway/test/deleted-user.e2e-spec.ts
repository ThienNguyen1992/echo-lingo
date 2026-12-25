import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  ACCESS_TOKEN_TTL_SECONDS,
  createEnvelope,
  ErrorResponse,
  ROUTING_KEYS,
} from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { DeletedUserConsumer } from '../src/auth/deleted-user.consumer';
import { DELETED_USER_TTL_SECONDS, DeletedUserStore } from '../src/auth/deleted-user.store';
import type { MemoryDeletedUserStore } from '../src/auth/deleted-user.store';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// T009 (feature 015, US3): once user.deleted arrives, the gateway refuses the learner's tokens at
// once, for every route, and does not touch anybody else.

const ROUTES = [
  '/api/users/me',
  '/api/topics',
  '/api/sessions/123',
  '/api/recordings/abc',
  '/api/pronunciation/practice/categories',
];

describe('deleted learner marker at the gateway (T009)', () => {
  let app: INestApplication;
  let upstream: Server;
  let store: MemoryDeletedUserStore;
  let reached = 0;
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((_req, res) => {
      reached += 1;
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
    store = app.get(DeletedUserStore) as MemoryDeletedUserStore;
  });

  afterAll(async () => {
    await app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    process.env = savedEnv;
  });

  beforeEach(() => {
    reached = 0;
    store.failing = false;
  });

  const consumer = () => app.get(DeletedUserConsumer);
  const deleted = (userId: string) => createEnvelope(ROUTING_KEYS.USER_DELETED, { userId });

  it('the consumer marks the learner for a little longer than an access token lives', async () => {
    const userId = randomUUID();

    await consumer().onUserDeleted(deleted(userId));

    expect(store.marked.get(userId)).toBe(DELETED_USER_TTL_SECONDS);
    expect(DELETED_USER_TTL_SECONDS).toBeGreaterThan(ACCESS_TOKEN_TTL_SECONDS);
  });

  it.each(ROUTES)(
    '%s → 401 for a token of a deleted learner, and no service is reached',
    async (path) => {
      const userId = randomUUID();
      const token = await bearer(userId);
      await request(app.getHttpServer()).get(path).set('authorization', token).expect(200);
      reached = 0;

      await consumer().onUserDeleted(deleted(userId));
      const res = await request(app.getHttpServer())
        .get(path)
        .set('authorization', token)
        .expect(401);

      expect(ErrorResponse.parse(res.body).code).toBe('UNAUTHENTICATED');
      expect(res.headers['www-authenticate']).toBe('Bearer');
      expect(reached).toBe(0);
    },
  );

  it('other learners keep working', async () => {
    await consumer().onUserDeleted(deleted(randomUUID()));

    await request(app.getHttpServer())
      .get('/api/users/me')
      .set('authorization', await bearer(randomUUID()))
      .expect(200);
    expect(reached).toBe(1);
  });

  it('a marker store outage lets the request through (fail open, like the rate limiter)', async () => {
    store.failing = true;

    await request(app.getHttpServer())
      .get('/api/users/me')
      .set('authorization', await bearer(randomUUID()))
      .expect(200);
  });

  it('a store failure while marking makes the consumer throw, so the message is dead-lettered', async () => {
    store.failing = true;

    await expect(consumer().onUserDeleted(deleted(randomUUID()))).rejects.toThrow('redis down');
  });
});
