import type { ComponentName } from '@echo-lingo/contracts';

import type { GatewayConfig } from '../config/env.schema';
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

/** Every internal service of the routing table (routes.ts) with its health URL. */
export function readAggregatedHealthConfig(config: GatewayConfig): AggregatedHealthConfig {
  return {
    timeoutMs: config.HEALTH_TIMEOUT_MS,
    targets: buildRoutingTable(config).flatMap((component) =>
      component.healthUrl && !component.public
        ? [{ service: component.name, url: component.healthUrl }]
        : [],
    ),
  };
}
