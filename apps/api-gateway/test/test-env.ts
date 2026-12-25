import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER } from '@echo-lingo/contracts';
import { AmqpConnectionManager } from '@golevelup/nestjs-rabbitmq';
import type { TestingModuleBuilder } from '@nestjs/testing';
import { SignJWT } from 'jose';

import { DeletedUserStore, MemoryDeletedUserStore } from '../src/auth/deleted-user.store';
import { RATE_LIMIT_STORE } from '../src/rate-limit/rate-limit.module';
import { MemoryRateLimitStore } from '../src/rate-limit/rate-limit.store';

/** The key pair user-svc would hold; the gateway gets only the public half. */
const TEST_KEYS = generateKeyPairSync('ed25519');

/** A complete, valid gateway environment (env.schema.ts); tests override what they exercise. */
export function gatewayTestEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    WEB_ORIGIN: 'http://localhost:3000',
    REDIS_URL: 'redis://127.0.0.1:9',
    RABBITMQ_URL: 'amqp://127.0.0.1:9',
    USER_SVC_URL: 'http://127.0.0.1:9',
    CONVERSATION_SVC_URL: 'http://127.0.0.1:9',
    MEDIA_SVC_URL: 'http://127.0.0.1:9',
    SPEECH_SVC_URL: 'http://127.0.0.1:9',
    PRONUNCIATION_SVC_URL: 'http://127.0.0.1:9',
    JWT_PUBLIC_KEY: TEST_KEYS.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    ...overrides,
  };
}

export interface TestTokenOptions {
  sub?: string;
  /** Seconds from now; negative = already expired. */
  expiresIn?: number;
  issuer?: string;
  audience?: string;
  key?: KeyObject;
}

/** An access token as user-svc signs it (TokenService), with knobs to break it. */
export async function signTestToken(options: TestTokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ onb: true })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setSubject(options.sub ?? randomUUID())
    .setIssuer(options.issuer ?? ACCESS_TOKEN_ISSUER)
    .setAudience(options.audience ?? ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + (options.expiresIn ?? 900))
    .sign(options.key ?? TEST_KEYS.privateKey);
}

/** `Authorization` header value with a valid token for `sub`. */
export async function bearer(sub?: string): Promise<string> {
  return `Bearer ${await signTestToken({ sub })}`;
}

/** Rate-limit counters in memory instead of Redis, and no live broker unless overridden. */
export function withMemoryRateLimit(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder
    .overrideProvider(RATE_LIMIT_STORE)
    .useValue(new MemoryRateLimitStore())
    .overrideProvider(DeletedUserStore)
    .useValue(new MemoryDeletedUserStore())
    .overrideProvider(AmqpConnectionManager)
    .useValue(new AmqpConnectionManager());
}
