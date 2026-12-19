'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';

import { ReportCorrections } from '@/components/report/report-corrections';
import { ReportOverview } from '@/components/report/report-overview';
import { ReportTranscript } from '@/components/report/report-transcript';
import { ReportVocabulary } from '@/components/report/report-vocabulary';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { REPORT_COPY } from '@/lib/report/copy';
import { getSessionReport, sessionReportKey } from '@/lib/report/report-api';

const PENDING_RETRY_MS = 2000;

function isNotFoundOrOpen(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 409);
}

/**
 * Post-session report view (FB-17 -> FB-21): polls `/api/sessions/:id/report` while 202 pending,
 * never opens a socket on `/history/[sessionId]`, and degrades quietly on 404 so existing mistake
 * history views continue working unchanged.
 */
export function SessionReport({ sessionId }: { sessionId: string }) {
  const report = useQuery({
    queryKey: sessionReportKey(sessionId),
    queryFn: () => getSessionReport(sessionId),
    retry: (count, error) => !isNotFoundOrOpen(error) && count < 2,
    // Asks again only while the last answer was "pending": an error (404 once the server has given
    // up on a report) keeps the old pending data, so the status is checked too.
    refetchInterval: (query) =>
      query.state.status === 'success' && query.state.data?.status === 'pending'
        ? PENDING_RETRY_MS
        : false,
  });

  const session = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => apiAuthed(`/api/sessions/${sessionId}`, SessionDetail),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  if (report.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {REPORT_COPY.pendingTitle}
      </p>
    );
  }
  if (report.isError) {
    if (isNotFoundOrOpen(report.error)) return null;
    return (
      <p data-testid="report-error" className="text-sm text-destructive">
        {REPORT_COPY.loadError}
      </p>
    );
  }
  if (report.data.status === 'pending') {
    return (
      <div role="status" className="rounded-xl border bg-card p-5">
        <p className="font-medium">{REPORT_COPY.pendingTitle}</p>
        <p className="mt-1 text-sm text-muted-foreground">{REPORT_COPY.pendingHint}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <ReportOverview
        report={report.data}
        durationSec={session.data?.durationSec ?? null}
        turnCount={session.data?.turnCount ?? null}
      />
      <ReportCorrections items={report.data.corrections} />
      <ReportVocabulary items={report.data.vocabulary} />
      {session.data && <ReportTranscript messages={session.data.messages} />}
    </div>
  );
}
