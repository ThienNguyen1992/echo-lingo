import 'reflect-metadata';

import { ErrorResponse } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

describe('api-gateway rate limit (FR-013)', () => {
  let app: INestApplication;
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '3';
    // Without REDIS_URL the counters live in memory (same rules as the Redis store).
    Reflect.deleteProperty(process.env, 'REDIS_URL');
    for (const key of ['USER_SVC_URL', 'CONVERSATION_SVC_URL', 'MEDIA_SVC_URL']) {
      process.env[key] = 'http://127.0.0.1:9';
    }
    process.env.SPEECH_SVC_URL = 'http://127.0.0.1:9';
    process.env.PRONUNCIATION_SVC_URL = 'http://127.0.0.1:9';
    process.env.HEALTH_TIMEOUT_MS = '200';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = savedEnv;
  });

  it('returns 429 RATE_LIMITED with retry-after once the per-minute limit is exceeded', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 3; i++) await request(server).get('/api/health').expect(200);

    const res = await request(server)
      .get('/api/health')
      .set('x-request-id', 'rate-limit-0001')
      .expect(429);
    expect(ErrorResponse.parse(res.body)).toMatchObject({
      code: 'RATE_LIMITED',
      requestId: 'rate-limit-0001',
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it('never limits the gateway own /health (used by the Docker healthcheck)', async () => {
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).get('/health').expect(200);
  });
});
