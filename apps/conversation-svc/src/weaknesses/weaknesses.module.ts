import { Module } from '@nestjs/common';

import { McModule } from '../mc/mc.module';

import { WeaknessPracticeService } from './weakness-practice.service';
import { WeaknessesController } from './weaknesses.controller';

/** Feature 014: the Weaknesses list. The history port is bound to its Prisma adapter in PersistenceModule. */
@Module({
  imports: [McModule],
  controllers: [WeaknessesController],
  providers: [WeaknessPracticeService],
  exports: [WeaknessPracticeService],
})
export class WeaknessesModule {}
