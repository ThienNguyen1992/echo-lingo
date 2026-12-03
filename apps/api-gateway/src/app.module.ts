import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import { AggregatedHealthModule } from './health/aggregated-health.module';

export const SERVICE_NAME = 'api-gateway';
export const DEFAULT_PORT = 4000;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
    }),
    AggregatedHealthModule,
  ],
})
export class AppModule {}
