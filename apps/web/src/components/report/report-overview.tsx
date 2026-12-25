import { formatDuration } from '@/lib/conversation/messages';
import { REPORT_COPY } from '@/lib/report/copy';
import type { ReadySessionReport } from '@/lib/report/report-api';

interface OverviewProps {
  report: ReadySessionReport;
  durationSec: number | null;
  turnCount: number | null;
}

/** The short notice, truncation notice, and written summary at the top of the report (FB-17). Plain text only. */
export function ReportSummary({ report }: { report: ReadySessionReport }) {
  if (report.status !== 'short' && !report.summary && !report.analysedRecentOnly) return null;
  return (
    <section aria-labelledby="report-summary-title" className="flex flex-col gap-2">
      <h2 id="report-summary-title" className="text-xl font-semibold">
        {REPORT_COPY.summaryHeading}
      </h2>
      {report.status === 'short' && (
        <p className="rounded-lg border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          {REPORT_COPY.shortNotice}
        </p>
      )}
      {report.analysedRecentOnly && (
        <p
          data-testid="report-recent-only-notice"
          className="rounded-lg border bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
        >
          {REPORT_COPY.recentOnlyNotice}
        </p>
      )}
      {report.summary && <p className="text-sm leading-relaxed">{report.summary}</p>}
    </section>
  );
}

/** Key speaking measures (FB-17). Plain text only. */
export function ReportOverview({ report, durationSec, turnCount }: OverviewProps) {
  const metrics = [
    {
      label: REPORT_COPY.durationLabel,
      value: durationSec !== null ? formatDuration(durationSec) : REPORT_COPY.missingMetric,
    },
    {
      label: REPORT_COPY.turnsLabel,
      value:
        turnCount !== null ? `${turnCount} ${REPORT_COPY.turnsUnit}` : REPORT_COPY.missingMetric,
    },
    {
      label: REPORT_COPY.wpmLabel,
      value:
        report.wordsPerMinute !== null
          ? `${Math.round(report.wordsPerMinute)} ${REPORT_COPY.wpmUnit}`
          : REPORT_COPY.missingMetric,
    },
    {
      label: REPORT_COPY.fillerLabel,
      value: String(report.fillerCount),
    },
    {
      label: REPORT_COPY.pronunciationLabel,
      value:
        report.avgPronunciationScore !== null
          ? `${Math.round(report.avgPronunciationScore)}/100`
          : REPORT_COPY.missingMetric,
    },
  ];

  return (
    <section aria-labelledby="report-overview-title" className="flex flex-col gap-4">
      <h2 id="report-overview-title" className="text-xl font-semibold">
        {REPORT_COPY.overviewHeading}
      </h2>
      <dl
        data-testid="report-metrics"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5"
      >
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{metric.label}</dt>
            <dd className="mt-1 text-base font-semibold">{metric.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
