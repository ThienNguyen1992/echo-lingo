import { REVIEW_LIMITS, ReviewRatingRequest } from '@echo-lingo/contracts';
import { z } from 'zod';

import { ZodBodyPipe } from '../common/zod-body.pipe';

/** Query params for `GET /review/queue?limit=20` (`limit` 1..20, default 20). */
export const ReviewQueueQuery = z.object({
  limit: z
    .union([z.undefined(), z.string().regex(/^\d+$/)])
    .transform((value) => (value === undefined ? REVIEW_LIMITS.roundSize : Number(value)))
    .pipe(z.int().min(1).max(REVIEW_LIMITS.roundSize)),
});
export type ReviewQueueQuery = z.infer<typeof ReviewQueueQuery>;

export const reviewQueueQueryPipe = new ZodBodyPipe(ReviewQueueQuery);
export const reviewRatingPipe = new ZodBodyPipe(ReviewRatingRequest);
