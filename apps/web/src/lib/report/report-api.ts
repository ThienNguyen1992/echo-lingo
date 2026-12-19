import { MistakeKind } from '@echo-lingo/contracts';
import { z } from 'zod';

import { apiAuthed } from '@/lib/api-client';

export const ReportCorrection = z.object({
  original: z.string(),
  corrected: z.string(),
  explanationVi: z.string(),
  type: MistakeKind,
});
export type ReportCorrection = z.infer<typeof ReportCorrection>;

export const ReportVocabulary = z.object({
  phrase: z.string(),
  meaningVi: z.string(),
  example: z.string(),
});
export type ReportVocabulary = z.infer<typeof ReportVocabulary>;

export const PendingSessionReport = z.object({
  sessionId: z.string(),
  status: z.literal('pending'),
});
export type PendingSessionReport = z.infer<typeof PendingSessionReport>;

export const ReadySessionReport = z.object({
  sessionId: z.string(),
  status: z.enum(['ready', 'short']),
  summary: z.string(),
  corrections: z.array(ReportCorrection),
  vocabulary: z.array(ReportVocabulary),
  wordsPerMinute: z.number().min(0).nullable(),
  fillerCount: z.number().int().min(0),
  avgTurnWords: z.number().min(0),
  avgPronunciationScore: z.number().min(0).max(100).nullable(),
  createdAt: z.string(),
});
export type ReadySessionReport = z.infer<typeof ReadySessionReport>;

export const SessionReportResponse = z.discriminatedUnion('status', [
  PendingSessionReport,
  ReadySessionReport,
]);
export type SessionReportResponse = z.infer<typeof SessionReportResponse>;

export const sessionReportKey = (sessionId: string) => ['session-report', sessionId] as const;

/** Reads `/api/sessions/:id/report` (202 `{ status: 'pending' }` or 200 full report). */
export function getSessionReport(sessionId: string): Promise<SessionReportResponse> {
  return apiAuthed(`/api/sessions/${sessionId}/report`, SessionReportResponse);
}
