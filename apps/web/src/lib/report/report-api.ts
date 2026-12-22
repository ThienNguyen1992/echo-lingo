import { ReportRetryAccepted, SessionReportResponse } from '@echo-lingo/contracts';
import type { ReportWord } from '@echo-lingo/contracts';

import { apiAuthed } from '@/lib/api-client';

// Report v2 (feature 010): the shapes are the ones of the server, read from `@echo-lingo/contracts`.
export {
  ReadySessionReport,
  ReportRetryAccepted,
  SessionReportResponse,
} from '@echo-lingo/contracts';
export type {
  GoalResult,
  GoodPhrase,
  ListeningItem,
  PendingSessionReport,
  ReportCorrection,
  ReportPractice,
  ReviewItem,
  ReviewTable,
  SpeakAgain,
  UnavailableSessionReport,
  WeaknessPracticeReport,
} from '@echo-lingo/contracts';
export type ReportVocabulary = ReportWord;

export const sessionReportKey = (sessionId: string) => ['session-report', sessionId] as const;

/**
 * Reads `/api/sessions/:id/report`: 202 `{ status: 'pending' }`, 200 `{ status: 'unavailable',
 * retriesLeft }`, or 200 with the full report (`ready` or `short`).
 */
export function getSessionReport(sessionId: string): Promise<SessionReportResponse> {
  return apiAuthed(`/api/sessions/${sessionId}/report`, SessionReportResponse);
}

/** "Try again" (FR-031): 202 when the report is being made again; 409 or 429 when it cannot be. */
export function retrySessionReport(sessionId: string): Promise<ReportRetryAccepted> {
  return apiAuthed(`/api/sessions/${sessionId}/report/retry`, ReportRetryAccepted, {
    method: 'POST',
  });
}
