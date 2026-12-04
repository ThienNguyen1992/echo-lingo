import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { Module, RequestMethod } from '@nestjs/common';

import { gatewayEnvSchema } from './config/env.schema';
import { AggregatedHealthModule } from './health/aggregated-health.module';
import { RateLimitMiddleware, RateLimitModule } from './rate-limit/rate-limit.module';
import { ProxyMiddleware, ProxyModule } from './routing/proxy.module';

export const SERVICE_NAME = 'api-gateway';
export const DEFAULT_PORT = 4000;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
      envSchema: gatewayEnvSchema,
    }),
    AggregatedHealthModule,
    RateLimitModule,
    ProxyModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Order matters: count the request first, then proxy it (or fall through to controllers).
    consumer
      .apply(RateLimitMiddleware, ProxyMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
