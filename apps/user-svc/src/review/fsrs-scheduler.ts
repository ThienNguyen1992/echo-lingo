import type { ReviewRating } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';
import type { Card, Grade, State } from 'ts-fsrs';
import { fsrs, generatorParameters, Rating } from 'ts-fsrs';

import type { CardMemoryState } from './review-scheduler';
import { ReviewScheduler } from './review-scheduler';

const TARGET_RETENTION = 0.9;

const TO_GRADE: Record<ReviewRating, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

function toLibraryCard(card: CardMemoryState): Card {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as State,
    ...(card.lastReview ? { last_review: card.lastReview } : {}),
  };
}

function fromLibraryCard(card: Card): CardMemoryState {
  return {
    state: card.state,
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.last_review ?? null,
  };
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter) & Strategy pattern
 * (https://refactoring.guru/design-patterns/strategy): adapts `ts-fsrs` (`fsrs` with
 * `request_retention = 0.9`, `enable_fuzz = false`) to the `ReviewScheduler` port.
 */
@Injectable()
export class FsrsScheduler extends ReviewScheduler {
  private readonly engine = fsrs(
    generatorParameters({
      request_retention: TARGET_RETENTION,
      enable_fuzz: false,
    }),
  );

  schedule(card: CardMemoryState, rating: ReviewRating, now: Date): CardMemoryState {
    const result = this.engine.next(toLibraryCard(card), now, TO_GRADE[rating]);
    return fromLibraryCard(result.card);
  }
}
