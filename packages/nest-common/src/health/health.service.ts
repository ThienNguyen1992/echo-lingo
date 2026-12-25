import type { ServiceHealth } from '@echo-lingo/contracts';
import type { OnApplicationShutdown } from '@nestjs/common';
import { Inject, Injectable } from '@nestjs/common';

import { SERVICE_OPTIONS } from '../service-options';
import type { CommonModuleOptions } from '../service-options';

import { runIndicator } from './health-indicator';
import type { HealthIndicator } from './health-indicator';

/** DI token: the dependency indicators of this service (from `CommonModule.forRoot`). */
export const HEALTH_INDICATORS = Symbol('HEALTH_INDICATORS');

/** Builds data-model.md ServiceHealth: all checks run in parallel; one down → service down. */
@Injectable()
export class HealthService implements OnApplicationShutdown {
  private readonly startedAt = Date.now();

  constructor(
    @Inject(SERVICE_OPTIONS) private readonly options: CommonModuleOptions,
    @Inject(HEALTH_INDICATORS) private readonly indicators: HealthIndicator[],
  ) {}

  async getHealth(): Promise<ServiceHealth> {
    const checks = await Promise.all(this.indicators.map((indicator) => runIndicator(indicator)));
    return {
      service: this.options.service,
      status: checks.some((check) => check.status === 'down') ? 'down' : 'up',
      version: this.options.version ?? '0.0.0',
      uptimeSec: Math.floor((Date.now() - this.startedAt) / 1000),
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled(this.indicators.map((indicator) => indicator.close?.()));
  }
}
