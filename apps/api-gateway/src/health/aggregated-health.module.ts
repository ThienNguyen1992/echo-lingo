import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import type { GatewayConfig } from '../config/env.schema';

import { AggregatedHealthController } from './aggregated-health.controller';
import { AggregatedHealthService } from './aggregated-health.service';
import { AGGREGATED_HEALTH_CONFIG, readAggregatedHealthConfig } from './health-targets';

@Module({
  controllers: [AggregatedHealthController],
  providers: [
    AggregatedHealthService,
    {
      provide: AGGREGATED_HEALTH_CONFIG,
      inject: [APP_CONFIG],
      useFactory: (config: GatewayConfig) => readAggregatedHealthConfig(config),
    },
  ],
})
export class AggregatedHealthModule {}
