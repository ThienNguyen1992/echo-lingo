import { DEPENDENCY_TIMEOUT_MS, missingSetting } from '../health-indicator';
import type { HealthIndicator } from '../health-indicator';

/** MinIO is up when its liveness endpoint answers 2xx. */
export function minioIndicator(
  endpoint: string | undefined,
  setting = 'MINIO_ENDPOINT',
): HealthIndicator {
  return {
    name: 'minio',
    async check() {
      if (!endpoint) throw missingSetting(setting);
      const url = new URL('/minio/health/live', endpoint);
      const res = await fetch(url, { signal: AbortSignal.timeout(DEPENDENCY_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    },
  };
}
