import type {
  ReviewQueue,
  ReviewRatingRequest,
  ReviewRatingResponse,
  ReviewSummary,
} from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';

import { reviewQueueQueryPipe, reviewRatingPipe } from './review.dto';
import type { ReviewQueueQuery } from './review.dto';
import { ReviewService } from './review.service';

/**
 * contracts/rest-and-events.md (feature 011): the gateway forwards `/api/review/*` as
 * `/review/*`. Every handler takes the learner id solely from `@CurrentUserId()`, so a caller
 * reads or mutates only their own flashcards.
 */
@Controller('review')
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get('summary')
  @Header('cache-control', 'no-store')
  summary(@CurrentUserId() userId: string): Promise<ReviewSummary> {
    return this.review.summary(userId);
  }

  @Get('queue')
  @Header('cache-control', 'no-store')
  queue(
    @CurrentUserId() userId: string,
    @Query(reviewQueueQueryPipe) query: ReviewQueueQuery,
  ): Promise<ReviewQueue> {
    return this.review.queue(userId, query.limit);
  }

  @Post('cards/:id/rating')
  @HttpCode(HttpStatus.OK)
  @Header('cache-control', 'no-store')
  rate(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body(reviewRatingPipe) body: ReviewRatingRequest,
  ): Promise<ReviewRatingResponse> {
    return this.review.rate(userId, id, body);
  }

  @Delete('cards/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('cache-control', 'no-store')
  remove(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.review.remove(userId, id);
  }
}
