import type { ComponentName } from '@echo-lingo/contracts';

import { buildRoutingTable } from '../routing/routes';

/** A backend component whose GET /health the gateway aggregates (data-model.md Component). */
export interface HealthTarget {
  service: ComponentName;
  /** data-model.md Component.healthUrl */
  url: string;
}

export interface AggregatedHealthConfig {
  /** Per-call budget (`HEALTH_TIMEOUT_MS`, default 3000): a slower component counts as down. */
  timeoutMs: number;
  targets: HealthTarget[];
}

/** DI token for {@link AggregatedHealthConfig}. */
export const AGGREGATED_HEALTH_CONFIG = Symbol('AGGREGATED_HEALTH_CONFIG');

const DEFAULT_TIMEOUT_MS = 3000;

/**
 * Every internal service of the routing table (routes.ts) with its health URL. Phase 6 (T084)
 * moves `HEALTH_TIMEOUT_MS` and the service URLs into the validated env schema.
 */
export function readAggregatedHealthConfig(
  env: NodeJS.ProcessEnv = process.env,
): AggregatedHealthConfig {
  const timeout = Number(env.HEALTH_TIMEOUT_MS);
  return {
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
    targets: buildRoutingTable(env).flatMap((component) =>
      component.healthUrl && !component.public
        ? [{ service: component.name, url: component.healthUrl }]
        : [],
    ),
  };
}
