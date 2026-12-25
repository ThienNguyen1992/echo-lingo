import { Module } from '@nestjs/common';

import { HealthController } from './health.controller';
import { HealthService } from './health.service';

/**
 * Exposes GET /health. Imported by `CommonModule`, which provides `SERVICE_OPTIONS` and
 * `HEALTH_INDICATORS`; `HealthService` is exported so the gateway can report itself.
 */
@Module({ controllers: [HealthController], providers: [HealthService], exports: [HealthService] })
export class HealthModule {}
