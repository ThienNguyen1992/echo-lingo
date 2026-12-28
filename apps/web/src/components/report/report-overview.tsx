import { Clock, Gauge, MessagesSquare, Mic, Pause } from 'lucide-react';

import { Mascot } from '@/components/mascot';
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
      {report.summary && (
        <div className="rise-in flex items-center gap-4 rounded-2xl border bg-brand-soft p-4">
          <Mascot mood="happy" className="w-16" />
          <p className="min-w-0 break-words text-sm leading-relaxed">{report.summary}</p>
        </div>
      )}
    </section>
  );
}

/** Key speaking measures (FB-17). Plain text only. */
export function ReportOverview({ report, durationSec, turnCount }: OverviewProps) {
  const metrics = [
    {
      icon: Clock,
      label: REPORT_COPY.durationLabel,
      value: durationSec !== null ? formatDuration(durationSec) : REPORT_COPY.missingMetric,
    },
    {
      icon: MessagesSquare,
      label: REPORT_COPY.turnsLabel,
      value:
        turnCount !== null ? `${turnCount} ${REPORT_COPY.turnsUnit}` : REPORT_COPY.missingMetric,
    },
    {
      icon: Gauge,
      label: REPORT_COPY.wpmLabel,
      value:
        report.wordsPerMinute !== null
          ? `${Math.round(report.wordsPerMinute)} ${REPORT_COPY.wpmUnit}`
          : REPORT_COPY.missingMetric,
    },
    {
      icon: Pause,
      label: REPORT_COPY.fillerLabel,
      value: String(report.fillerCount),
    },
    {
      icon: Mic,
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
        className="rise-in-list grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5"
      >
        {metrics.map(({ icon: Icon, label, value }) => (
          <div key={label} className="rounded-xl border bg-card p-3 shadow-sm">
            <dt className="flex items-center gap-2 text-xs text-muted-foreground">
              <Icon aria-hidden className="size-4 shrink-0 text-brand-ink" />
              {label}
            </dt>
            <dd className="mt-1 text-base font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
