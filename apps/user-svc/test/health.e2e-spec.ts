import 'reflect-metadata';

import { generateKeyPairSync } from 'node:crypto';

import { ServiceHealth } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

const keys = generateKeyPairSync('ed25519');
/** PEM on one line with `\n`, as `npm run keys:jwt` prints it for `.env`. */
const oneLine = (pem: string) => pem.trim().replace(/\n/g, '\\n');

/** Valid settings whose servers do not exist: nothing listens on port 9 of localhost. */
const UNREACHABLE = {
  USER_DB_URL: 'postgresql://user_svc:pw@127.0.0.1:9/user_db',
  RABBITMQ_URL: 'amqp://echo:pw@127.0.0.1:9',
  JWT_PRIVATE_KEY: oneLine(keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()),
  JWT_PUBLIC_KEY: oneLine(keys.publicKey.export({ type: 'spki', format: 'pem' }).toString()),
  OIDC_COOKIE_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback',
  WEB_ORIGIN: 'http://localhost:3000',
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
