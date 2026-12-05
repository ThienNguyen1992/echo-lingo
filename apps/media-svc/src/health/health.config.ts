import { redisIndicator } from '@echo-lingo/nest-common';
import type { HealthIndicator } from '@echo-lingo/nest-common';

import type { MediaConfig } from '../config/env.schema';

/** media-svc depends on Redis (search cache and quota counters). */
export function healthIndicators(config: MediaConfig): HealthIndicator[] {
  return [redisIndicator(config.REDIS_URL)];
}
