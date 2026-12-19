import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

const http = { protocols: ['http', 'https'] };

/** api-gateway settings (contracts/routing-and-logging.md), validated at startup (FR-010). */
export const gatewayEnvSchema = z.object({
  /** Browser origin allowed by CORS (the web client). */
  WEB_ORIGIN: env.url(http),
  GATEWAY_PORT: env.port(4000),
  RATE_LIMIT_PER_MINUTE: env.int({ min: 1, default: 100 }),
  /** Per-service budget of /api/health; ≤ 4500 keeps the whole report under 5 s (FR-005). */
  HEALTH_TIMEOUT_MS: env.int({ min: 100, max: 4500, default: 3000 }),
  USER_SVC_URL: env.url(http),
  CONVERSATION_SVC_URL: env.url(http),
  MEDIA_SVC_URL: env.url(http),
  SPEECH_SVC_URL: env.url(http),
  PRONUNCIATION_SVC_URL: env.url(http),
  /** Feature 003 (FR-006): chat messages per learner per minute on the conversation socket. */
  CHAT_RATE_LIMIT_PER_MINUTE: env.int({ min: 1, default: 30 }),
  /** Rate-limit counters. */
  REDIS_URL: env.url({ protocols: ['redis', 'rediss'] }),
  /** Feature 010 (FB-12): receives `session.report_ready` to push `report:ready` to learners. */
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),
  /** Feature 002: verifies the access tokens signed by user-svc (the private key stays there). */
  JWT_PUBLIC_KEY: env.ed25519Key({
    kind: 'public',
    hint: 'run `npm run keys:jwt --workspace=user-svc` and paste JWT_PUBLIC_KEY into .env',
  }),
});

export type GatewayConfig = AppConfig<typeof gatewayEnvSchema>;
