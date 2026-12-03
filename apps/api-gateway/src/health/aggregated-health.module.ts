import { Module } from '@nestjs/common';

import { AggregatedHealthController } from './aggregated-health.controller';
import { AggregatedHealthService } from './aggregated-health.service';
import { AGGREGATED_HEALTH_CONFIG, readAggregatedHealthConfig } from './health-targets';

@Module({
  controllers: [AggregatedHealthController],
  providers: [
    AggregatedHealthService,
    // Read when the app starts (not at import time), so tests can set the environment first.
    { provide: AGGREGATED_HEALTH_CONFIG, useFactory: () => readAggregatedHealthConfig() },
  ],
})
export class AggregatedHealthModule {}
