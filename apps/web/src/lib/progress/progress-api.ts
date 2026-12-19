import { z } from 'zod';

import { apiAuthed } from '@/lib/api-client';

export type ProgressDays = 7 | 30;

export const DailyProgressEntry = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  minutes: z.number().min(0),
  sessions: z.number().int().min(0),
  wpmAvg: z.number().min(0).nullable(),
  pronunciationAvg: z.number().min(0).max(100).nullable(),
  pronunciationAttempts: z.number().int().min(0),
});
export type DailyProgressEntry = z.infer<typeof DailyProgressEntry>;

export const LearnerProgress = z.object({
  days: z.union([z.literal(7), z.literal(30)]),
  streak: z.number().int().min(0),
  totalMinutes: z.number().min(0),
  totalSessions: z.number().int().min(0),
  wpmAvg: z.number().min(0).nullable(),
  pronunciationAvg: z.number().min(0).max(100).nullable(),
  series: z.array(DailyProgressEntry),
});
export type LearnerProgress = z.infer<typeof LearnerProgress>;

export const learnerProgressKey = (days: ProgressDays) => ['learner-progress', days] as const;

/** Reads `/api/users/me/progress?days=7|30` (FB-16 / FB-23). */
export function getLearnerProgress(days: ProgressDays): Promise<LearnerProgress> {
  return apiAuthed(`/api/users/me/progress?days=${days}`, LearnerProgress);
}
