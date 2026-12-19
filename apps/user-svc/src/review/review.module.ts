import { Module } from '@nestjs/common';

import { FsrsScheduler } from './fsrs-scheduler';
import { ReviewImportService } from './review-import.service';
import { ReviewItemsConsumer } from './review-items.consumer';
import { ReviewScheduler } from './review-scheduler';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';

/** Spaced-review module in user-svc (feature 011): FSRS scheduling, consumer, and REST API. */
@Module({
  controllers: [ReviewController],
  providers: [
    { provide: ReviewScheduler, useClass: FsrsScheduler },
    ReviewImportService,
    ReviewItemsConsumer,
    ReviewService,
  ],
  exports: [ReviewService, ReviewImportService, ReviewScheduler],
})
export class ReviewModule {}
