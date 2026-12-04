import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

/** media-svc settings (contracts/routing-and-logging.md), validated at startup (FR-010). */
export const mediaEnvSchema = z.object({
  /** Search cache and API quota counters. */
  REDIS_URL: env.url({ protocols: ['redis', 'rediss'] }),
});

export type MediaConfig = AppConfig<typeof mediaEnvSchema>;
