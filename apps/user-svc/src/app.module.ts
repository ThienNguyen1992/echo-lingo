import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import { AccountModule } from './account/account.module';
import { AuthModule } from './auth/auth.module';
import { GoogleAuthModule } from './auth/google/google-auth.module';
import { userEnvSchema } from './config/env.schema';
import { EventsModule } from './events/events.module';
import { healthIndicators } from './health/health.config';
import { PersistenceModule } from './persistence/persistence.module';
import { ProfileModule } from './profile/profile.module';
import { ProgressModule } from './progress/progress.module';
import { ReviewModule } from './review/review.module';
import { DemoLearnerSeeder } from './seed/demo-learner.seeder';

export const SERVICE_NAME = 'user-svc';
export const DEFAULT_PORT = 4001;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
      envSchema: userEnvSchema,
      healthIndicators,
    }),
    PersistenceModule,
    EventsModule,
    AuthModule,
    AccountModule,
    GoogleAuthModule,
    ProfileModule,
    ProgressModule,
    ReviewModule,
  ],
  providers: [DemoLearnerSeeder],
})
export class AppModule {}
