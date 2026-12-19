import type { ReviewRating } from '@echo-lingo/contracts';

/** Persisted FSRS memory state mirrored on `ReviewCard` (`ts-fsrs@6.0.1` Card fields). */
export interface CardMemoryState {
  state: number;
  due: Date;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: Date | null;
}

/**
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): interchangeable
 * spaced-repetition scheduling policy injected into `ReviewService` (`FsrsScheduler` in
 * production, `FakeReviewScheduler` in deterministic unit tests).
 */
export abstract class ReviewScheduler {
  abstract schedule(card: CardMemoryState, rating: ReviewRating, now: Date): CardMemoryState;
}
