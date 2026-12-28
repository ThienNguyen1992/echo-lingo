'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { MascotNote } from '@/components/mascot';
import { ReportCorrections } from '@/components/report/report-corrections';
import { ReportGoals } from '@/components/report/report-goals';
import { ReportGoodPhrases } from '@/components/report/report-good-phrases';
import { ReportListening } from '@/components/report/report-listening';
import { ReportOverview, ReportSummary } from '@/components/report/report-overview';
import { ReportReviewTable } from '@/components/report/report-review-table';
import { ReportSpeakAgain } from '@/components/report/report-speak-again';
import { ReportTranscript } from '@/components/report/report-transcript';
import { ReportVocabulary } from '@/components/report/report-vocabulary';
import { ReportWeaknessPractice } from '@/components/report/report-weakness-practice';
import { ReportPracticeLink } from '@/components/weakness/practice-link';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { REPORT_COPY } from '@/lib/report/copy';
import { canRetry, retriesText } from '@/lib/report/exercise';
import { getSessionReport, retrySessionReport, sessionReportKey } from '@/lib/report/report-api';
import type { ReadySessionReport, SessionReportResponse } from '@/lib/report/report-api';

const PENDING_RETRY_MS = 2000;

function isNotFoundOrOpen(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 409);
}

/** 404: this conversation has no report (made before reports existed); 409: it is still open. */
function hasNoReport(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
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
  if (report.isError) return <ReportProblem error={report.error} />;
  return <ReportBody sessionId={sessionId} data={report.data} session={session.data} />;
}

/** 404: no report for this conversation (made before reports existed); 409: still open, say nothing. */
function ReportProblem({ error }: { error: unknown }) {
  if (hasNoReport(error)) {
    return (
      <p data-testid="report-none" className="text-sm text-muted-foreground">
        {REPORT_COPY.noReport}
      </p>
    );
  }
  if (isNotFoundOrOpen(error)) return null;
  return (
    <p data-testid="report-error" className="text-sm text-destructive">
      {REPORT_COPY.loadError}
    </p>
  );
}

/** One answer of the report route: being made, could not be made, or the report itself. */
function ReportBody({
  sessionId,
  data,
  session,
}: {
  sessionId: string;
  data: SessionReportResponse;
  session: SessionDetail | undefined;
}) {
  if (data.status === 'pending') {
    return (
      <MascotNote mood="thinking" role="status">
        <p className="font-medium">{REPORT_COPY.pendingTitle}</p>
        <p className="text-sm text-muted-foreground">{REPORT_COPY.pendingHint}</p>
      </MascotNote>
    );
  }
  if (data.status === 'unavailable') {
    return <UnavailableReport sessionId={sessionId} retriesLeft={data.retriesLeft} />;
  }
  return (
    <div className="flex flex-col gap-8">
      <ReportSummary report={data} />
      <ReportWeaknessPractice practice={data.weaknessPractice} />
      <ReportReviewTable report={data} />
      <ReportCorrections items={data.corrections} />
      <ReportVocabulary items={data.vocabulary} />
      <ReportGoodPhrases items={data.goodPhrases} />
      <ReportOverview
        report={data}
        durationSec={session?.durationSec ?? null}
        turnCount={session?.turnCount ?? null}
      />
      <Exercises practice={data.practice} />
      <ReportGoals results={data.goalResults} />
      {session && <ReportTranscript messages={session.messages} />}
      <ReportPracticeLink />
    </div>
  );
}

/** Both exercises under one heading; nothing at all when the report has none (the call failed or the report is short). */
function Exercises({ practice }: { practice: ReadySessionReport['practice'] }) {
  if (!practice || (practice.listening.length === 0 && !practice.speakAgain)) return null;
  return (
    <section aria-labelledby="report-exercises-title" className="flex flex-col gap-5">
      <h2 id="report-exercises-title" className="text-xl font-semibold">
        {REPORT_COPY.exercisesHeading}
      </h2>
      <ReportListening items={practice.listening} />
      {practice.speakAgain && <ReportSpeakAgain exercise={practice.speakAgain} />}
    </section>
  );
}

/** The report could not be made: say so, and offer "Try again" while tries are left (FR-018, FR-031). */
function UnavailableReport({ sessionId, retriesLeft }: { sessionId: string; retriesLeft: number }) {
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: () => retrySessionReport(sessionId),
    // 202: the report is being made again, so ask for it and let the page poll.
    onSuccess: () => client.invalidateQueries({ queryKey: sessionReportKey(sessionId) }),
    // 409 or 429: the state moved on (a new report, or no tries left); read it again.
    onError: () => client.invalidateQueries({ queryKey: sessionReportKey(sessionId) }),
  });
  return (
    <MascotNote mood="thinking" role="status" data-testid="report-unavailable">
      <p className="font-medium">{REPORT_COPY.unavailableTitle}</p>
      <p className="text-sm text-muted-foreground">{REPORT_COPY.unavailableHint}</p>
      <p data-testid="retries-left" className="text-sm">
        {retriesText(retriesLeft)}
      </p>
      {canRetry(retriesLeft) && (
        <button
          type="button"
          data-testid="report-retry"
          disabled={retry.isPending}
          onClick={() => retry.mutate()}
          className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
        >
          {retry.isPending ? REPORT_COPY.retrying : REPORT_COPY.retryButton}
        </button>
      )}
      {retry.isError && (
        <p role="alert" className="text-sm text-destructive">
          {REPORT_COPY.retryFailed}
        </p>
      )}
    </MascotNote>
  );
}
