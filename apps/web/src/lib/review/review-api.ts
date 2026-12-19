import {
  REVIEW_LIMITS,
  ReviewQueue,
  ReviewRatingRequest,
  ReviewRatingResponse,
  ReviewSummary,
} from '@echo-lingo/contracts';
import { z } from 'zod';

import { apiAuthed } from '@/lib/api-client';

export type {
  ReviewCardView,
  ReviewQueue,
  ReviewRating,
  ReviewRatingRequest,
  ReviewRatingResponse,
  ReviewSummary,
} from '@echo-lingo/contracts';

export const reviewSummaryKey = ['review', 'summary'] as const;
export const reviewQueueKey = (limit = REVIEW_LIMITS.roundSize) =>
  ['review', 'queue', limit] as const;

export function getReviewSummary(): Promise<ReviewSummary> {
  return apiAuthed('/api/review/summary', ReviewSummary);
}

export function getReviewQueue(limit = REVIEW_LIMITS.roundSize): Promise<ReviewQueue> {
  return apiAuthed(`/api/review/queue?limit=${limit}`, ReviewQueue);
}

export function rateCard(cardId: string, body: ReviewRatingRequest): Promise<ReviewRatingResponse> {
  const clean = ReviewRatingRequest.parse(body);
  return apiAuthed(`/api/review/cards/${cardId}/rating`, ReviewRatingResponse, {
    method: 'POST',
    body: JSON.stringify(clean),
    headers: { 'content-type': 'application/json' },
  });
}

export async function removeCard(cardId: string): Promise<void> {
  await apiAuthed(`/api/review/cards/${cardId}`, z.undefined(), { method: 'DELETE' });
}
