import { minioIndicator, postgresIndicator, rabbitmqIndicator } from '@echo-lingo/nest-common';
import type { HealthIndicator } from '@echo-lingo/nest-common';

import type { ConversationConfig } from '../config/env.schema';

/** conversation-svc depends on its database, the event broker and the recordings bucket. */
export function healthIndicators(config: ConversationConfig): HealthIndicator[] {
  return [
    postgresIndicator(config.CONVERSATION_DB_URL),
    rabbitmqIndicator(config.RABBITMQ_URL),
    minioIndicator(config.MINIO_ENDPOINT),
  ];
}
