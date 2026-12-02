import type { ServiceHealth } from '@echo-lingo/contracts';
import { Controller, Get, Inject } from '@nestjs/common';

import { SERVICE_OPTIONS } from '../service-options';
import type { CommonModuleOptions } from '../service-options';

/**
 * GET /health — data-model.md ServiceHealth. Phase 2: no dependency checks yet (`checks: []`);
 * indicators for postgres/redis/rabbitmq/minio arrive in US2 (T043-T047).
 */
@Controller('health')
export class HealthController {
  private readonly startedAt = Date.now();

  constructor(@Inject(SERVICE_OPTIONS) private readonly options: CommonModuleOptions) {}

  @Get()
  getHealth(): ServiceHealth {
    return {
      service: this.options.service,
      status: 'up',
      version: this.options.version ?? process.env.npm_package_version ?? '0.0.0',
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
      checks: [],
      timestamp: new Date().toISOString(),
    };
  }
}
