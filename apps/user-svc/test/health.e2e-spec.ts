import 'reflect-metadata';

import { ServiceHealth } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

describe('user-svc GET /health', () => {
  let app: INestApplication;
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    // No dependency is configured in this test: every check must be down and name its setting.
    for (const key of ['USER_DB_URL', 'RABBITMQ_URL']) Reflect.deleteProperty(process.env, key);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = savedEnv;
  });

  it('reports one check per registered dependency and is down (503) without them', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(503);
    const body = ServiceHealth.parse(res.body);
    expect(body).toMatchObject({ service: 'user-svc', status: 'down', version: '0.1.0' });
    expect(body.checks.map((check) => check.name)).toEqual(['postgres', 'rabbitmq']);
    expect(body.checks.map((check) => check.error)).toEqual(
      ['USER_DB_URL', 'RABBITMQ_URL'].map((key) => `${key} is not set`),
    );
  });
});
