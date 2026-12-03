import { ServiceHealth } from '@echo-lingo/contracts';
import type { AggregatedHealth, ComponentHealth } from '@echo-lingo/contracts';
import { HealthService } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import { AGGREGATED_HEALTH_CONFIG } from './health-targets';
import type { AggregatedHealthConfig, HealthTarget } from './health-targets';

/**
 * data-model.md AggregatedHealth.status transitions:
 * all up → healthy · every backend service down → down · anything else → degraded.
 */
export function computeOverallStatus(components: ComponentHealth[]): AggregatedHealth['status'] {
  if (components.every((c) => c.status === 'up')) return 'healthy';
  const backend = components.filter((c) => c.service !== 'api-gateway');
  if (backend.length > 0 && backend.every((c) => c.status === 'down')) return 'down';
  return 'degraded';
}

const elapsedSince = (started: number) => Math.round(performance.now() - started);

/** One component: its own report, or `down` without details on timeout / refused / bad body. */
async function checkComponent(target: HealthTarget, timeoutMs: number): Promise<ComponentHealth> {
  const started = performance.now();
  try {
    const res = await fetch(new URL('/health', target.url), {
      signal: AbortSignal.timeout(timeoutMs),
    });
    // 503 still carries a ServiceHealth body (status down, failing checks): keep it as details.
    const parsed = ServiceHealth.safeParse(await res.json());
    const latencyMs = elapsedSince(started);
    if (!parsed.success) return { service: target.service, status: 'down', latencyMs };
    return { service: target.service, status: parsed.data.status, latencyMs, details: parsed.data };
  } catch {
    return { service: target.service, status: 'down' };
  }
}

/** GET /api/health: calls every component in parallel, each within `HEALTH_TIMEOUT_MS`. */
@Injectable()
export class AggregatedHealthService {
  constructor(
    @Inject(AGGREGATED_HEALTH_CONFIG) private readonly config: AggregatedHealthConfig,
    private readonly ownHealth: HealthService,
  ) {}

  async check(): Promise<AggregatedHealth> {
    const started = performance.now();
    const { targets, timeoutMs } = this.config;
    const [self, settled] = await Promise.all([
      Promise.allSettled([this.ownHealth.getHealth()]),
      Promise.allSettled(targets.map((target) => checkComponent(target, timeoutMs))),
    ]);
    const gateway: ComponentHealth =
      self[0]?.status === 'fulfilled'
        ? { service: 'api-gateway', status: self[0].value.status, details: self[0].value }
        : { service: 'api-gateway', status: 'down' };
    const backend = targets.map((target, i): ComponentHealth => {
      const result = settled[i];
      return result?.status === 'fulfilled'
        ? result.value
        : { service: target.service, status: 'down' };
    });
    const components = [gateway, ...backend];
    return {
      status: computeOverallStatus(components),
      components,
      checkedAt: new Date().toISOString(),
      durationMs: elapsedSince(started),
    };
  }
}
