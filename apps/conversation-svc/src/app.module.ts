import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import { conversationEnvSchema } from './config/env.schema';
import { healthIndicators } from './health/health.config';

export const SERVICE_NAME = 'conversation-svc';
export const DEFAULT_PORT = 4002;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
      envSchema: conversationEnvSchema,
      healthIndicators,
    }),
  ],
})
export class AppModule {}
