import type { AggregatedHealth } from '@echo-lingo/contracts';
import { Controller, Get } from '@nestjs/common';

import { AggregatedHealthService } from './aggregated-health.service';

/**
 * GET /api/health (contracts/gateway-health.openapi.yaml): always 200 — the body says whether
 * the platform is healthy, degraded or down.
 */
@Controller('api/health')
export class AggregatedHealthController {
  constructor(private readonly health: AggregatedHealthService) {}

  @Get()
  getHealth(): Promise<AggregatedHealth> {
    return this.health.check();
  }
}
