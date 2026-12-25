import type { ComponentName } from '@echo-lingo/contracts';

import type { AppConfig, EnvSchema } from './config/env';
import type { HealthIndicator } from './health/health-indicator';
import type { HttpClientOptions } from './http';
import type { LoggingOptions } from './logging/logger.module';

/** DI token for the options passed to `CommonModule.forRoot`. */
export const SERVICE_OPTIONS = Symbol('SERVICE_OPTIONS');

export interface CommonModuleOptions<S extends EnvSchema = EnvSchema> {
  /** data-model.md Component.name of the service using the module. */
  service: ComponentName;
  /** Reported in GET /health; use `readPackageVersion(...)`. Falls back to `0.0.0`. */
  version?: string;
  /**
   * The service's settings (zod object, built with `env.*`). Validated at startup together with
   * NODE_ENV, LOG_LEVEL and PORT; the result is injectable as APP_CONFIG.
   */
  envSchema?: S;
  /**
   * Dependencies reported by GET /health, built from the validated settings
   * (e.g. `[postgresIndicator(config.USER_DB_URL), rabbitmqIndicator(config.RABBITMQ_URL)]`).
   */
  healthIndicators?(config: AppConfig<S>): HealthIndicator[];
  /** JSON logger settings; the level defaults to `LOG_LEVEL`. */
  logging?: LoggingOptions;
  /** Shared outbound HTTP client (`HTTP_CLIENT`): 5 s per attempt, 2 retries by default. */
  httpClient?: HttpClientOptions;
}
