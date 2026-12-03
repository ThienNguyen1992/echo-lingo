import { redisIndicator } from '@echo-lingo/nest-common';
import type { HealthIndicator } from '@echo-lingo/nest-common';

/** media-svc depends on Redis (search cache and quota counters). */
export function healthIndicators(env: NodeJS.ProcessEnv = process.env): HealthIndicator[] {
  return [redisIndicator(env.REDIS_URL, 'REDIS_URL')];
}
