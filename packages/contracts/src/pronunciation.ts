import { z } from 'zod';

/**
 * Pronunciation progress (feature 008, specs/008-pronunciation-practice/contracts/progress-api.md):
 * what user-svc answers on `GET /users/me/pronunciation-progress`. The event that feeds it,
 * `pronunciation.assessed`, is in `events/`.
 */

const Score = z.number().min(0).max(100);

/** Today's scored attempts (calendar day in Asia/Ho_Chi_Minh) and their mean `overall`. */
export const PronunciationToday = z.strictObject({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  attempts: z.int().min(0),
  /** null until the first scored attempt of the day. */
  average: Score.nullable(),
});
export type PronunciationToday = z.infer<typeof PronunciationToday>;

/** The most recent scored attempt of one sound group. */
export const PronunciationGroupScore = z.strictObject({
  category: z.string().min(1),
  overall: Score,
  accuracy: Score,
  fluency: Score,
  prosody: Score,
  scoredAt: z.iso.datetime({ offset: true }),
});
export type PronunciationGroupScore = z.infer<typeof PronunciationGroupScore>;

export const PronunciationProgress = z.strictObject({
  today: PronunciationToday,
  /** Only the groups the learner has tried. */
  groups: z.array(PronunciationGroupScore),
});
export type PronunciationProgress = z.infer<typeof PronunciationProgress>;
