import { z } from 'zod';

import { ComponentName } from './common.js';

/** data-model.md DependencyCheck.name */
export const DependencyName = z.enum(['postgres', 'redis', 'rabbitmq', 'minio', 'models']);
export type DependencyName = z.infer<typeof DependencyName>;

/** data-model.md DependencyCheck (status, latencyMs, error — error never contains secrets). */
export const DependencyCheck = z.object({
  name: DependencyName,
  status: z.enum(['up', 'down']),
  latencyMs: z.int().nonnegative().optional(),
  error: z.string().optional(),
});
export type DependencyCheck = z.infer<typeof DependencyCheck>;

/** data-model.md ServiceHealth.status */
export const ServiceStatus = z.enum(['up', 'starting', 'down']);
export type ServiceStatus = z.infer<typeof ServiceStatus>;

/** data-model.md ServiceHealth — body of GET /health on every component. */
export const ServiceHealth = z.object({
  service: ComponentName,
  status: ServiceStatus,
  version: z.string().min(1),
  uptimeSec: z.int().nonnegative(),
  checks: z.array(DependencyCheck),
  timestamp: z.iso.datetime(),
});
export type ServiceHealth = z.infer<typeof ServiceHealth>;

/** data-model.md ComponentHealth — one entry of the aggregated report. */
export const ComponentHealth = z.object({
  service: ComponentName,
  status: ServiceStatus,
  latencyMs: z.int().nonnegative().optional(),
  details: ServiceHealth.optional(),
});
export type ComponentHealth = z.infer<typeof ComponentHealth>;

/** data-model.md AggregatedHealth — body of GET /api/health on the gateway. */
export const AggregatedHealth = z.object({
  status: z.enum(['healthy', 'degraded', 'down']),
  components: z.array(ComponentHealth),
  checkedAt: z.iso.datetime(),
  durationMs: z.int().min(0).max(5000),
});
export type AggregatedHealth = z.infer<typeof AggregatedHealth>;
