import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

/** conversation-svc settings (contracts/routing-and-logging.md), validated at startup (FR-010). */
export const conversationEnvSchema = z.object({
  /** Its own database only (Principle I): role `conversation_svc` on `conversation_db`. */
  CONVERSATION_DB_URL: env.url({ protocols: ['postgres', 'postgresql'] }),
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),
  MINIO_ENDPOINT: env.url({ protocols: ['http', 'https'] }),
  /** Service account limited to the recordings bucket (created by infra/minio/init.sh). */
  MINIO_ACCESS_KEY: env.string(),
  MINIO_SECRET_KEY: env.string(),
  MINIO_BUCKET: env.string({ default: 'voice-recordings' }),
});

export type ConversationConfig = AppConfig<typeof conversationEnvSchema>;
