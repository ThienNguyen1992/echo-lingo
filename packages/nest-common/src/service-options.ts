import type { ComponentName } from '@echo-lingo/contracts';
import type { ZodType } from 'zod';

import type { HealthIndicator } from './health/health-indicator';

/** DI token for the options passed to `CommonModule.forRoot`. */
export const SERVICE_OPTIONS = Symbol('SERVICE_OPTIONS');

export interface CommonModuleOptions {
  /** data-model.md Component.name of the service using the module. */
  service: ComponentName;
  /** Reported in GET /health; use `readPackageVersion(...)`. Falls back to `0.0.0`. */
  version?: string;
  /**
   * Service-specific settings schema. Optional until Phase 6 (T084-T089); until then only
   * `PORT` and `LOG_LEVEL` are read (the default port is passed to `bootstrapService`).
   */
  envSchema?: ZodType;
  /**
   * Dependencies reported by GET /health (e.g. `[postgresIndicator(url), rabbitmqIndicator(url)]`).
   * Called once when the app starts; omit for a service without dependencies.
   */
  healthIndicators?: () => HealthIndicator[];
}
