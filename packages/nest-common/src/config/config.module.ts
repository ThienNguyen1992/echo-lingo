import type { ComponentName } from '@echo-lingo/contracts';
import type { DynamicModule } from '@nestjs/common';
import { Module } from '@nestjs/common';
import { z } from 'zod';

import { APP_CONFIG, validateEnv } from './env';
import type { EnvSchema } from './env';

/**
 * Validates `process.env` when the app starts (FR-010): the APP_CONFIG factory throws a
 * ConfigError naming every missing or invalid key, so the service never starts half-configured.
 * `bootstrapService` turns that error into one log line and exit code 1.
 */
@Module({})
export class ConfigModule {
  static forRoot(service: ComponentName, schema: EnvSchema = z.object({})): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: APP_CONFIG, useFactory: () => validateEnv(service, schema) }],
      exports: [APP_CONFIG],
    };
  }
}
