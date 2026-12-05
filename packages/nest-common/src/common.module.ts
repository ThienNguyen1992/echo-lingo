import type { DynamicModule } from '@nestjs/common';
import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';

import { readLogLevel } from './config/base-config';
import { ConfigModule } from './config/config.module';
import { APP_CONFIG } from './config/env';
import type { AppConfig, EnvSchema } from './config/env';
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
 * service the shared cross-cutting setup — validated settings, request id (CLS), JSON logs,
 * uniform errors, health with dependency indicators and the outbound HTTP client.
 */
@Global()
@Module({})
export class CommonModule {
  /**
   * The options of the last `forRoot` call (one per process: the service's AppModule). Read by
   * `bootstrapService` to validate the settings before Nest starts, so a bad setting prints one
   * clean line instead of a framework stack trace.
   */
  static registered?: CommonModuleOptions;

  static forRoot<S extends EnvSchema>(options: CommonModuleOptions<S>): DynamicModule {
    CommonModule.registered = options as CommonModuleOptions;
    const logging = { level: readLogLevel(), ...options.logging };
    const config = ConfigModule.forRoot(options.service, options.envSchema);
    return {
      module: CommonModule,
      imports: [
        config,
        CorrelationModule,
        createLoggerModule(options.service, logging),
        HealthModule,
      ],
      providers: [
        { provide: SERVICE_OPTIONS, useValue: options },
        {
          provide: HEALTH_INDICATORS,
          inject: [APP_CONFIG],
          useFactory: (settings: AppConfig<S>) => options.healthIndicators?.(settings) ?? [],
        },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        {
          provide: HTTP_CLIENT,
          inject: [ClsService],
          useFactory: (cls: ClsService) =>
            createHttpClient(() => (cls.isActive() ? cls.getId() : undefined), options.httpClient),
        },
      ],
      exports: [config, SERVICE_OPTIONS, HEALTH_INDICATORS, HTTP_CLIENT, HealthModule],
    };
  }
}
