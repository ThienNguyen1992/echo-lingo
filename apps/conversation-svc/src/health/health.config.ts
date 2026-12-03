import { minioIndicator, postgresIndicator, rabbitmqIndicator } from '@echo-lingo/nest-common';
import type { HealthIndicator } from '@echo-lingo/nest-common';

/** conversation-svc depends on its database, the event broker and the recordings bucket. */
export function healthIndicators(env: NodeJS.ProcessEnv = process.env): HealthIndicator[] {
  return [
    postgresIndicator(env.CONVERSATION_DB_URL, 'CONVERSATION_DB_URL'),
    rabbitmqIndicator(env.RABBITMQ_URL, 'RABBITMQ_URL'),
    minioIndicator(env.MINIO_ENDPOINT, 'MINIO_ENDPOINT'),
  ];
}
