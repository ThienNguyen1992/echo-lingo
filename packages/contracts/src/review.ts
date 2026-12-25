import { z } from 'zod';

import { Uuid } from './common.js';
import { REPORT_LIMITS, ReviewGroup, ReviewKind } from './report.js';

/** Feature 011 (spec FR-006, FR-008, FR-014): spaced-review caps and retention window. */
export const REVIEW_LIMITS = {
  newPerDay: 20,
  roundSize: 20,
  retentionDays: 30,
} as const;

/** Four FSRS self-rating buttons: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export const REVIEW_RATINGS = [1, 2, 3, 4] as const;
export const ReviewRating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type ReviewRating = z.infer<typeof ReviewRating>;

const bounded = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

/** One flashcard as the review page gets it (`contracts/rest-and-events.md` ReviewCardView). */
export const ReviewCardView = z.object({
  id: Uuid,
  kind: ReviewKind,
  group: ReviewGroup,
  prompt: bounded({ min: 1, max: 1000 }),
  answer: bounded({ min: 1, max: 1000 }),
  example: bounded(REPORT_LIMITS.example).optional(),
  /** FSRS state: 0 new, 1 learning, 2 review, 3 relearning (data-model.md ReviewCard.state). */
  state: z.int().min(0).max(3),
  reps: z.int().min(0),
  due: z.iso.datetime(),
});
export type ReviewCardView = z.infer<typeof ReviewCardView>;

/** Learner spaced-review counts returned by `GET /api/review/summary`. */
export const ReviewSummary = z.object({
  dueNow: z.int().min(0),
  newAvailable: z.int().min(0).max(REVIEW_LIMITS.newPerDay),
  total: z.int().min(0),
  reviewedToday: z.int().min(0),
  retention30d: z.number().min(0).max(1).nullable(),
  nextDue: z.iso.datetime().nullable(),
});
export type ReviewSummary = z.infer<typeof ReviewSummary>;

/** One review round returned by `GET /api/review/queue` (due first, then new, at most 20). */
export const ReviewQueue = z.object({
  cards: z.array(ReviewCardView).max(REVIEW_LIMITS.roundSize),
});
export type ReviewQueue = z.infer<typeof ReviewQueue>;

/** `POST /api/review/cards/:id/rating`: typed answer stays in the browser, only `matched` is sent. */
export const ReviewRatingRequest = z.object({
  rating: ReviewRating,
  expectedReps: z.int().min(0),
  matched: z.boolean().optional(),
});
export type ReviewRatingRequest = z.infer<typeof ReviewRatingRequest>;

/** `POST /api/review/cards/:id/rating` 200 response. */
export const ReviewRatingResponse = z.object({
  id: Uuid,
  state: z.int().min(0).max(3),
  due: z.iso.datetime(),
  scheduledDays: z.int().min(0),
  reps: z.int().min(0),
});
export type ReviewRatingResponse = z.infer<typeof ReviewRatingResponse>;
