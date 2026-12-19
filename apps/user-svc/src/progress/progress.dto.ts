import { z } from 'zod';

import { ZodBodyPipe } from '../common/zod-body.pipe';

/** Allowed window sizes for `GET /users/me/progress?days=7|30`. */
export const ProgressQuery = z.object({
  days: z
    .enum(['7', '30'])
    .default('7')
    .transform((value) => Number(value) as 7 | 30),
});
export type ProgressQuery = z.infer<typeof ProgressQuery>;

export const progressQueryPipe = new ZodBodyPipe(ProgressQuery);

const Score = z.number().min(0).max(100);

export const DailyProgressEntry = z.strictObject({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minutes: z.number().min(0),
  sessions: z.int().min(0),
  wpmAvg: z.number().min(0).nullable(),
  pronunciationAvg: Score.nullable(),
  pronunciationAttempts: z.int().min(0),
});
export type DailyProgressEntry = z.infer<typeof DailyProgressEntry>;

export const LearnerProgress = z.strictObject({
  days: z.union([z.literal(7), z.literal(30)]),
  streak: z.int().min(0),
  totalMinutes: z.number().min(0),
  totalSessions: z.int().min(0),
  wpmAvg: z.number().min(0).nullable(),
  pronunciationAvg: Score.nullable(),
  series: z.array(DailyProgressEntry),
});
export type LearnerProgress = z.infer<typeof LearnerProgress>;
