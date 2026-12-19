import { REVIEW_LIMITS } from '@echo-lingo/contracts';
import type {
  ReviewCardView,
  ReviewQueue,
  ReviewRatingRequest,
  ReviewRatingResponse,
  ReviewSummary,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { startOfVietnamDay } from '../progress/vietnam-day';

import { ReviewCardRepository } from './review-card.repository';
import type { ReviewCardRecord } from './review-card.repository';
import { ReviewScheduler } from './review-scheduler';

const DAY_MS = 86_400_000;

function toCardView(card: ReviewCardRecord): ReviewCardView {
  return {
    id: card.id,
    kind: card.kind,
    group: card.itemGroup,
    prompt: card.prompt,
    answer: card.answer,
    ...(card.example ? { example: card.example } : {}),
    state: card.state,
    reps: card.reps,
    due: card.due.toISOString(),
  };
}

/**
 * Orchestrates spaced-review summary, queue construction, FSRS rating, and soft removal.
 * Never logs or stores learner-typed answers or card text (spec FR-017).
 */
@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    private readonly cards: ReviewCardRepository,
    private readonly scheduler: ReviewScheduler,
  ) {}

  async summary(userId: string, now = new Date()): Promise<ReviewSummary> {
    const dayStart = startOfVietnamDay(now);
    const retentionStart = new Date(now.getTime() - REVIEW_LIMITS.retentionDays * DAY_MS);
    const [counts, newShownToday, reviewedToday, retention] = await Promise.all([
      this.cards.counts(userId, now),
      this.cards.newShownSince(userId, dayStart),
      this.cards.reviewedSince(userId, dayStart),
      this.cards.retentionSince(userId, retentionStart),
    ]);
    const newAvailable = Math.max(
      0,
      Math.min(REVIEW_LIMITS.newPerDay - newShownToday, counts.newCards),
    );
    return {
      dueNow: counts.dueNow,
      newAvailable,
      total: counts.total,
      reviewedToday,
      retention30d: retention.total === 0 ? null : retention.passed / retention.total,
      nextDue: counts.nextDue ? counts.nextDue.toISOString() : null,
    };
  }

  async queue(userId: string, limit: number, now = new Date()): Promise<ReviewQueue> {
    const due = await this.cards.findDue(userId, now, limit);
    const remainingSlots = limit - due.length;
    if (remainingSlots <= 0) {
      return { cards: due.map(toCardView) };
    }
    const newShownToday = await this.cards.newShownSince(userId, startOfVietnamDay(now));
    const newQuota = Math.max(0, REVIEW_LIMITS.newPerDay - newShownToday);
    const takeNew = Math.min(remainingSlots, newQuota);
    const fresh = takeNew > 0 ? await this.cards.findNew(userId, takeNew) : [];
    return { cards: [...due, ...fresh].map(toCardView) };
  }

  async rate(
    userId: string,
    cardId: string,
    body: ReviewRatingRequest,
    now = new Date(),
  ): Promise<ReviewRatingResponse> {
    const outcome = await this.cards.applyRating({
      userId,
      cardId,
      expectedReps: body.expectedReps,
      rating: body.rating,
      matched: body.matched ?? null,
      now,
      schedule: (memory) => this.scheduler.schedule(memory, body.rating, now),
    });
    if (outcome.outcome === 'missing') {
      throw new NotFoundException('Review card not found');
    }
    if (outcome.outcome === 'conflict') {
      throw new ApiException(HttpStatus.CONFLICT, 'CARD_CHANGED', 'Review card has changed', {
        card: {
          id: outcome.card.id,
          state: outcome.card.state,
          reps: outcome.card.reps,
          due: outcome.card.due.toISOString(),
        },
      });
    }
    this.logger.log(
      {
        cardId: outcome.card.id,
        rating: body.rating,
        matched: body.matched ?? null,
        state: outcome.card.state,
        reps: outcome.card.reps,
      },
      'review card rated',
    );
    return {
      id: outcome.card.id,
      state: outcome.card.state,
      due: outcome.card.due.toISOString(),
      scheduledDays: outcome.card.scheduledDays,
      reps: outcome.card.reps,
    };
  }

  async remove(userId: string, cardId: string, now = new Date()): Promise<void> {
    const removed = await this.cards.softRemove(userId, cardId, now);
    if (!removed) {
      throw new NotFoundException('Review card not found');
    }
    this.logger.log({ cardId }, 'review card removed');
  }
}
