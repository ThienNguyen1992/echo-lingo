import 'reflect-metadata';

import { ServiceHealth } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

/** Valid settings whose servers do not exist: nothing listens on port 9 of localhost. */
const UNREACHABLE = {
  USER_DB_URL: 'postgresql://user_svc:pw@127.0.0.1:9/user_db',
  RABBITMQ_URL: 'amqp://echo:pw@127.0.0.1:9',
};

describe('user-svc', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it('GET /health lists every registered dependency and is down (503) when none answers', async () => {
    Object.assign(process.env, UNREACHABLE);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();
    try {
      const res = await request(app.getHttpServer()).get('/health').expect(503);
      const body = ServiceHealth.parse(res.body);
      expect(body).toMatchObject({ service: 'user-svc', status: 'down', version: '0.1.0' });
      expect(body.checks.map((check) => check.name)).toEqual(['postgres', 'rabbitmq']);
      expect(body.checks.every((check) => check.status === 'down')).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('does not start when a required setting is missing, and names it (FR-010)', async () => {
    Object.assign(process.env, UNREACHABLE);
    const missing = ['USER_DB_URL', 'RABBITMQ_URL'];
    for (const key of missing) Reflect.deleteProperty(process.env, key);
    const error = await Test.createTestingModule({ imports: [AppModule] })
      .compile()
      .then(
        () => undefined,
        (failure: unknown) => failure,
      );
    expect(error).toBeInstanceOf(Error);
    for (const key of missing) expect(String(error)).toContain(`${key} is required but not set`);
  });
});
