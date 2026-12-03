import type { DynamicModule } from '@nestjs/common';
import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';

import { readLogLevel } from './config/base-config';
import { CorrelationModule } from './correlation/correlation.module';
import { AllExceptionsFilter } from './errors/all-exceptions.filter';
import { HealthModule } from './health/health.module';
import { HEALTH_INDICATORS } from './health/health.service';
import { createHttpClient, HTTP_CLIENT } from './http';
import { createLoggerModule } from './logging/logger.module';
import { SERVICE_OPTIONS } from './service-options';
import type { CommonModuleOptions } from './service-options';

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): one import gives every
 * service the shared cross-cutting setup — request id (CLS), JSON logs, uniform errors, health
 * with dependency indicators and the outbound HTTP client. Config validation (US4) is added here
 * without changing any service's AppModule.
 */
@Global()
@Module({})
export class CommonModule {
  static forRoot(options: CommonModuleOptions): DynamicModule {
    const logging = { level: readLogLevel(), ...options.logging };
    return {
      module: CommonModule,
      imports: [CorrelationModule, createLoggerModule(options.service, logging), HealthModule],
      providers: [
        { provide: SERVICE_OPTIONS, useValue: options },
        // A factory, so connection settings are read when the app starts, not at import time.
        { provide: HEALTH_INDICATORS, useFactory: () => options.healthIndicators?.() ?? [] },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        {
          provide: HTTP_CLIENT,
          inject: [ClsService],
          useFactory: (cls: ClsService) =>
            createHttpClient(() => (cls.isActive() ? cls.getId() : undefined), options.httpClient),
        },
      ],
      exports: [SERVICE_OPTIONS, HEALTH_INDICATORS, HTTP_CLIENT, HealthModule],
    };
  }
}
