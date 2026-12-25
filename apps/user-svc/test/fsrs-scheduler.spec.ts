import type { ReviewRating } from '@echo-lingo/contracts';
import type { Grade } from 'ts-fsrs';
import { createEmptyCard, fsrs, generatorParameters, Rating } from 'ts-fsrs';

import { FsrsScheduler } from '../src/review/fsrs-scheduler';
import type { CardMemoryState } from '../src/review/review-scheduler';

const TO_RATING: Record<ReviewRating, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

function emptyMemory(createdAt: Date): CardMemoryState {
  const empty = createEmptyCard(createdAt);
  return {
    state: empty.state,
    due: empty.due,
    stability: empty.stability,
    difficulty: empty.difficulty,
    scheduledDays: empty.scheduled_days,
    learningSteps: empty.learning_steps,
    reps: empty.reps,
    lapses: empty.lapses,
    lastReview: empty.last_review ?? null,
  };
}

describe('FsrsScheduler (T006, SC-004)', () => {
  const now = new Date('2026-12-19T08:00:00.000Z');
  const scheduler = new FsrsScheduler();

  it('moves a new card rated Good out of the current due list, and brings Again back sooner', () => {
    const initial = emptyMemory(now);

    const good = scheduler.schedule(initial, 3, now);
    const again = scheduler.schedule(initial, 1, now);

    expect(good.due.getTime()).toBeGreaterThan(now.getTime());
    expect(good.reps).toBe(1);
    expect(again.due.getTime()).toBeGreaterThan(now.getTime());
    expect(again.due.getTime()).toBeLessThan(good.due.getTime());
  });

  it('graduated Good intervals grow across consecutive reviews with a fixed clock', () => {
    let card = emptyMemory(now);
    const first = scheduler.schedule(card, 3, now);
    expect(first.due.getTime()).toBeGreaterThan(now.getTime());

    const secondAt = first.due;
    card = scheduler.schedule(first, 3, secondAt);
    expect(card.due.getTime() - secondAt.getTime()).toBeGreaterThanOrEqual(86_400_000);
    expect(card.reps).toBe(2);
  });

  it('matches ts-fsrs directly for any rating history (SC-004)', () => {
    const raw = fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: false }));
    const history: Array<{ rating: ReviewRating; offsetMs: number }> = [
      { rating: 3, offsetMs: 0 },
      { rating: 3, offsetMs: 10 * 60_000 },
      { rating: 1, offsetMs: 3 * 86_400_000 },
      { rating: 4, offsetMs: 3 * 86_400_000 + 60_000 },
      { rating: 2, offsetMs: 10 * 86_400_000 },
    ];

    let adapted = emptyMemory(now);
    let direct = createEmptyCard(now);

    for (const step of history) {
      const at = new Date(now.getTime() + step.offsetMs);
      adapted = scheduler.schedule(adapted, step.rating, at);
      direct = raw.next(direct, at, TO_RATING[step.rating]).card;

      expect(adapted).toEqual({
        state: direct.state,
        due: direct.due,
        stability: direct.stability,
        difficulty: direct.difficulty,
        scheduledDays: direct.scheduled_days,
        learningSteps: direct.learning_steps,
        reps: direct.reps,
        lapses: direct.lapses,
        lastReview: direct.last_review ?? null,
      });
    }
  });
});
