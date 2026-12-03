import type { DynamicModule } from '@nestjs/common';
import { Global, Module } from '@nestjs/common';

import { HealthModule } from './health/health.module';
import { SERVICE_OPTIONS } from './service-options';
import type { CommonModuleOptions } from './service-options';

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): one import gives every
 * service the shared cross-cutting setup. Phase 2 wires health only; correlation id, logging,
 * error filter, config validation and the HTTP client are added here in US3/US4 without
 * changing any service's AppModule.
 */
@Global()
@Module({})
export class CommonModule {
  static forRoot(options: CommonModuleOptions): DynamicModule {
    return {
      module: CommonModule,
      imports: [HealthModule],
      providers: [{ provide: SERVICE_OPTIONS, useValue: options }],
      exports: [SERVICE_OPTIONS],
    };
  }
}
