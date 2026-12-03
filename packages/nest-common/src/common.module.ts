import type { DynamicModule } from '@nestjs/common';
import { Global, Module } from '@nestjs/common';

import { HealthModule } from './health/health.module';
import { HEALTH_INDICATORS } from './health/health.service';
import { SERVICE_OPTIONS } from './service-options';
import type { CommonModuleOptions } from './service-options';

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): one import gives every
 * service the shared cross-cutting setup. It wires health (with the service's dependency
 * indicators); correlation id, logging, error filter, config validation and the HTTP client are
 * added here in US3/US4 without changing any service's AppModule.
 */
@Global()
@Module({})
export class CommonModule {
  static forRoot(options: CommonModuleOptions): DynamicModule {
    return {
      module: CommonModule,
      imports: [HealthModule],
      providers: [
        { provide: SERVICE_OPTIONS, useValue: options },
        // A factory, so connection settings are read when the app starts, not at import time.
        { provide: HEALTH_INDICATORS, useFactory: () => options.healthIndicators?.() ?? [] },
      ],
      exports: [SERVICE_OPTIONS, HEALTH_INDICATORS, HealthModule],
    };
  }
}
