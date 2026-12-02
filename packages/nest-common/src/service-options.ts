import type { ComponentName } from '@echo-lingo/contracts';
import type { ZodType } from 'zod';

/** DI token for the options passed to `CommonModule.forRoot`. */
export const SERVICE_OPTIONS = Symbol('SERVICE_OPTIONS');

export interface CommonModuleOptions {
  /** data-model.md Component.name of the service using the module. */
  service: ComponentName;
  /** Port used when the `PORT` setting is absent (see contracts/routing-and-logging.md). */
  defaultPort: number;
  /** Reported in GET /health; defaults to `npm_package_version` or `0.0.0`. */
  version?: string;
  /**
   * Service-specific settings schema. Optional until Phase 6 (T084-T089); until then only
   * `PORT` and `LOG_LEVEL` are read.
   */
  envSchema?: ZodType;
}
