import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import { userEnvSchema } from './config/env.schema';
import { healthIndicators } from './health/health.config';

export const SERVICE_NAME = 'user-svc';
export const DEFAULT_PORT = 4001;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
      envSchema: userEnvSchema,
      healthIndicators,
    }),
  ],
})
export class AppModule {}
