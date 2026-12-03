import { Module } from '@nestjs/common';

import { HealthController } from './health.controller';

/** Exposes GET /health. Imported by `CommonModule`, which provides `SERVICE_OPTIONS`. */
@Module({ controllers: [HealthController] })
export class HealthModule {}
