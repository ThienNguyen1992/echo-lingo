import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

/** user-svc settings (contracts/routing-and-logging.md), validated at startup (FR-010). */
export const userEnvSchema = z.object({
  /** Its own database only (Principle I): role `user_svc` on `user_db`. */
  USER_DB_URL: env.url({ protocols: ['postgres', 'postgresql'] }),
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),
});

export type UserConfig = AppConfig<typeof userEnvSchema>;
