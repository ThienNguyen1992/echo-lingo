import Redis from 'ioredis';

import { DEPENDENCY_TIMEOUT_MS, missingSetting } from '../health-indicator';
import type { HealthIndicator } from '../health-indicator';

/** Redis is up when a fresh connection answers PING (no retries: health must be fast). */
export function redisIndicator(url: string | undefined, setting = 'REDIS_URL'): HealthIndicator {
  return {
    name: 'redis',
    async check() {
      if (!url) throw missingSetting(setting);
      const client = new Redis(url, {
        lazyConnect: true,
        connectTimeout: DEPENDENCY_TIMEOUT_MS,
        maxRetriesPerRequest: 0,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      });
      // Errors are reported by the rejected promise below, not as unhandled 'error' events.
      client.on('error', () => undefined);
      try {
        await client.connect();
        await client.ping();
      } finally {
        client.disconnect();
      }
    },
  };
}
