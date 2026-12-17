import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import { mediaEnvSchema } from './config/env.schema';
import { healthIndicators } from './health/health.config';
import { ImagesModule } from './images/images.module';
import { VideosModule } from './videos/videos.module';

export const SERVICE_NAME = 'media-svc';
export const DEFAULT_PORT = 4003;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
      envSchema: mediaEnvSchema,
      healthIndicators,
    }),
    VideosModule,
    ImagesModule,
  ],
})
export class AppModule {}
