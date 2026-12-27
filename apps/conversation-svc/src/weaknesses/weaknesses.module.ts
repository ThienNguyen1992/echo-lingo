import { Module } from '@nestjs/common';

import { McModule } from '../mc/mc.module';
import { SessionsModule } from '../sessions/sessions.module';
import { TopicsModule } from '../topics/topics.module';

import { HttpReviewWordsClient, ReviewWordsClient } from './review-words.client';
import { WeaknessPracticeService } from './weakness-practice.service';
import { WeaknessesController } from './weaknesses.controller';

/**
 * Feature 014: the Weaknesses list, the practice preview and its start. The history port is bound
 * to its Prisma adapter in PersistenceModule.
 */
@Module({
  imports: [McModule, SessionsModule, TopicsModule],
  controllers: [WeaknessesController],
  providers: [
    WeaknessPracticeService,
    { provide: ReviewWordsClient, useClass: HttpReviewWordsClient },
  ],
  exports: [WeaknessPracticeService, ReviewWordsClient],
})
export class WeaknessesModule {}
