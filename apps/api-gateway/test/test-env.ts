import type { TestingModuleBuilder } from '@nestjs/testing';

import { RATE_LIMIT_STORE } from '../src/rate-limit/rate-limit.module';
import { MemoryRateLimitStore } from '../src/rate-limit/rate-limit.store';

/** A complete, valid gateway environment (env.schema.ts); tests override what they exercise. */
export function gatewayTestEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    WEB_ORIGIN: 'http://localhost:3000',
    REDIS_URL: 'redis://127.0.0.1:9',
    USER_SVC_URL: 'http://127.0.0.1:9',
    CONVERSATION_SVC_URL: 'http://127.0.0.1:9',
    MEDIA_SVC_URL: 'http://127.0.0.1:9',
    SPEECH_SVC_URL: 'http://127.0.0.1:9',
    PRONUNCIATION_SVC_URL: 'http://127.0.0.1:9',
    ...overrides,
  };
}

/** Rate-limit counters in memory instead of Redis. */
export function withMemoryRateLimit(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder.overrideProvider(RATE_LIMIT_STORE).useValue(new MemoryRateLimitStore());
}
