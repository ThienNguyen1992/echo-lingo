import type { ReviewRating } from '@echo-lingo/contracts';

import type { CardMemoryState } from './review-scheduler';
import { ReviewScheduler } from './review-scheduler';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

const OFFSETS: Record<ReviewRating, { ms: number; days: number }> = {
  1: { ms: MINUTE_MS, days: 0 },
  2: { ms: DAY_MS, days: 1 },
  3: { ms: 3 * DAY_MS, days: 3 },
  4: { ms: 7 * DAY_MS, days: 7 },
};

/**
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): deterministic fixed-interval
 * `ReviewScheduler` for `ReviewService` and e2e tests (`Again`: +1 min, `Hard`: +1 d, `Good`: +3 d,
 * `Easy`: +7 d).
 */
export class FakeReviewScheduler extends ReviewScheduler {
  schedule(card: CardMemoryState, rating: ReviewRating, now: Date): CardMemoryState {
    const step = OFFSETS[rating];
    const nextState = rating === 1 ? (card.state >= 2 ? 3 : 1) : 2;
    const lapsed = rating === 1 && card.state >= 2 ? 1 : 0;
    return {
      state: nextState,
      due: new Date(now.getTime() + step.ms),
      stability: Math.max(1, card.stability + rating),
      difficulty: Math.max(1, 5 - rating),
      scheduledDays: step.days,
      learningSteps: rating === 1 ? 0 : card.learningSteps + 1,
      reps: card.reps + 1,
      lapses: card.lapses + lapsed,
      lastReview: now,
    };
  }
}
