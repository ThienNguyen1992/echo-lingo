import 'reflect-metadata';

import { generateKeyPairSync } from 'node:crypto';

import { ServiceHealth } from '@echo-lingo/contracts';
import { AmqpConnectionManager } from '@golevelup/nestjs-rabbitmq';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

import { TEST_ENV } from './support/test-env';

const UNREACHABLE = TEST_ENV;

describe('user-svc', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it('GET /health lists every registered dependency and is down (503) when none answers', async () => {
    Object.assign(process.env, UNREACHABLE);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AmqpConnectionManager)
      .useValue(new AmqpConnectionManager())
      .compile();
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

  it('does not start with a JWT key that is not Ed25519, and never prints the key (T013)', async () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const rsaPem = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    Object.assign(process.env, UNREACHABLE, {
      JWT_PRIVATE_KEY: rsaPem,
      JWT_PUBLIC_KEY: 'not-a-key',
      OIDC_COOKIE_SECRET: 'too-short',
    });
    const error = await Test.createTestingModule({ imports: [AppModule] })
      .compile()
      .then(
        () => undefined,
        (failure: unknown) => failure,
      );
    const message = String(error);
    expect(message).toContain('JWT_PRIVATE_KEY must be an Ed25519 PKCS8 private key');
    expect(message).toContain('JWT_PUBLIC_KEY must be an Ed25519 SPKI public key');
    expect(message).toContain('OIDC_COOKIE_SECRET must be at least 32 characters long');
    expect(message).not.toContain('BEGIN PRIVATE KEY');
  });
});
