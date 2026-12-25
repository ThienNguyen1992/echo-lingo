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

/** Longest sentence `POST /api/pronunciation/assess/custom` scores; the page offers no longer one. */
export const CUSTOM_SENTENCE_MAX_LENGTH = 200;

/**
 * Feature 012, Say it again: what `POST /api/pronunciation/assess/custom` answers. The service
 * owns the full shape (generated types in `generated/pronunciation-svc.ts`); this schema holds what
 * the browser reads, so an unexpected answer is refused instead of shown. `matchesSentence` says
 * whether the words heard are the sentence asked for: only then is the score shown (FR-024).
 */
const ScoreOrNull = Score.nullable();
export const CustomAssessmentResult = z
  .looseObject({
    sentenceId: z.string().min(1),
    quality: z.enum(['ok', 'warning', 'unusable']),
    reasons: z.array(z.string()),
    overall: ScoreOrNull,
    accuracy: ScoreOrNull,
    fluency: ScoreOrNull,
    prosody: ScoreOrNull,
    words: z.array(
      z.looseObject({
        index: z.int().min(0),
        text: z.string(),
        rating: z.enum(['good', 'understandable', 'wrong', 'missing']),
        score: z.int().min(0).max(100),
      }),
    ),
    matchesSentence: z.boolean(),
  })
  .refine((r) => r.quality !== 'unusable' || (r.overall === null && !r.matchesSentence), {
    error: 'an unusable recording has no score and is never a match',
  });
export type CustomAssessmentResult = z.infer<typeof CustomAssessmentResult>;
