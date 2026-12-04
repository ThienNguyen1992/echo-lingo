import type { ServiceHealth } from '@echo-lingo/contracts';
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';

import { HealthService } from './health.service';

/** The only part of the HTTP response this controller needs (works with any Nest adapter). */
interface StatusSettable {
  status(code: number): unknown;
}

/**
 * GET /health — data-model.md ServiceHealth with one check per dependency
 * (contracts/gateway-health.openapi.yaml: 200 when up or starting, 503 when down).
 */
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  async getHealth(@Res({ passthrough: true }) res: StatusSettable): Promise<ServiceHealth> {
    const report = await this.health.getHealth();
    if (report.status === 'down') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return report;
  }
}
