import { describe, expect, it } from 'vitest';

import {
  REVIEW_LIMITS,
  REVIEW_RATINGS,
  ReviewCardView,
  ReviewQueue,
  ReviewRating,
  ReviewRatingRequest,
  ReviewRatingResponse,
  ReviewSummary,
} from '../src/index.js';

const CARD_ID = '7d1b9c0e-3f55-4c1c-8a76-0a1b2c3d4e5f';

const validCard = {
  id: CARD_ID,
  kind: 'mistake' as const,
  group: 'grammar' as const,
  prompt: 'Yesterday I go to the market.',
  answer: 'Yesterday I went to the market.',
  example: 'I went there with my mom.',
  state: 0,
  reps: 0,
  due: '2026-12-19T10:00:00.000Z',
};

describe('review contracts (feature 011)', () => {
  it('fixes the spaced-review limits and ratings 1..4', () => {
    expect(REVIEW_LIMITS).toEqual({ newPerDay: 20, roundSize: 20, retentionDays: 30 });
    expect(REVIEW_RATINGS).toEqual([1, 2, 3, 4]);
    for (const r of [1, 2, 3, 4]) expect(ReviewRating.safeParse(r).success).toBe(true);
    for (const bad of [0, 5, 1.5, '3']) expect(ReviewRating.safeParse(bad).success).toBe(false);
  });

  it('validates ReviewCardView with or without example and rejects bad state or empty text', () => {
    expect(ReviewCardView.parse(validCard).id).toBe(CARD_ID);
    const withoutExample = { ...validCard };
    delete (withoutExample as { example?: string }).example;
    expect(ReviewCardView.parse(withoutExample).example).toBeUndefined();

    expect(ReviewCardView.safeParse({ ...validCard, state: 4 }).success).toBe(false);
    expect(ReviewCardView.safeParse({ ...validCard, state: -1 }).success).toBe(false);
    expect(ReviewCardView.safeParse({ ...validCard, reps: -1 }).success).toBe(false);
    expect(ReviewCardView.safeParse({ ...validCard, prompt: '   ' }).success).toBe(false);
    expect(ReviewCardView.safeParse({ ...validCard, example: 'x'.repeat(301) }).success).toBe(
      false,
    );
  });

  it('validates ReviewSummary bounds and nullable retention30d / nextDue', () => {
    const summary = {
      dueNow: 5,
      newAvailable: 20,
      total: 35,
      reviewedToday: 4,
      retention30d: 0.85,
      nextDue: '2026-12-20T08:00:00.000Z',
    };
    expect(ReviewSummary.parse(summary)).toEqual(summary);
    expect(
      ReviewSummary.parse({
        ...summary,
        dueNow: 0,
        newAvailable: 0,
        retention30d: null,
        nextDue: null,
      }),
    ).toMatchObject({ retention30d: null, nextDue: null });

    expect(ReviewSummary.safeParse({ ...summary, newAvailable: 21 }).success).toBe(false);
    expect(ReviewSummary.safeParse({ ...summary, retention30d: 1.1 }).success).toBe(false);
    expect(ReviewSummary.safeParse({ ...summary, dueNow: -1 }).success).toBe(false);
  });

  it('caps ReviewQueue at roundSize (20) cards', () => {
    const cards = Array.from({ length: REVIEW_LIMITS.roundSize }, () => validCard);
    expect(ReviewQueue.parse({ cards }).cards).toHaveLength(20);
    expect(ReviewQueue.safeParse({ cards: [...cards, validCard] }).success).toBe(false);
  });

  it('validates ReviewRatingRequest and ReviewRatingResponse', () => {
    expect(ReviewRatingRequest.parse({ rating: 3, expectedReps: 0, matched: true })).toEqual({
      rating: 3,
      expectedReps: 0,
      matched: true,
    });
    expect(ReviewRatingRequest.parse({ rating: 1, expectedReps: 2 })).toEqual({
      rating: 1,
      expectedReps: 2,
    });
    expect(ReviewRatingRequest.safeParse({ rating: 0, expectedReps: 0 }).success).toBe(false);
    expect(ReviewRatingRequest.safeParse({ rating: 3, expectedReps: -1 }).success).toBe(false);

    const res = {
      id: CARD_ID,
      state: 2,
      due: '2026-12-21T08:00:00.000Z',
      scheduledDays: 2,
      reps: 1,
    };
    expect(ReviewRatingResponse.parse(res)).toEqual(res);
    expect(ReviewRatingResponse.safeParse({ ...res, scheduledDays: -1 }).success).toBe(false);
  });
});
