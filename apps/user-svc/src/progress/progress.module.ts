import { APP_CONFIG } from '@echo-lingo/nest-common';
import { MessagingModule } from '@echo-lingo/nest-common/messaging';
import { Module } from '@nestjs/common';

import type { UserConfig } from '../config/env.schema';

import { ProgressController } from './progress.controller';
import { ProgressService } from './progress.service';
import { PronunciationProgressConsumer } from './pronunciation-progress.consumer';

/** Pronunciation progress: consumes `pronunciation.assessed` and serves the learner's own numbers. */
@Module({
  imports: [
    MessagingModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: UserConfig) => ({ url: config.RABBITMQ_URL }),
    }),
  ],
  controllers: [ProgressController],
  providers: [ProgressService, PronunciationProgressConsumer],
})
export class ProgressModule {}
