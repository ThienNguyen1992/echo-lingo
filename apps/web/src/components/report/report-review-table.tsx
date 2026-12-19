import Link from 'next/link';

import { REPORT_COPY, REVIEW_GROUP_LABELS } from '@/lib/report/copy';
import type { ReadySessionReport, ReviewItem } from '@/lib/report/report-api';
import { REVIEW_COPY } from '@/lib/review/copy';

const GROUPS = ['pronunciation', 'grammar', 'vocabulary', 'expression'] as const;

function TableOrEmpty({
  report,
  mistakes,
}: {
  report: ReadySessionReport;
  mistakes: ReviewItem[];
}) {
  if (report.pointsToPractise === 0) {
    return (
      <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        {REPORT_COPY.tableEmpty}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table data-testid="report-review-table" className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2">
              {REPORT_COPY.tableGroupHeader}
            </th>
            <th scope="col" className="px-3 py-2">
              {REPORT_COPY.tableCountHeader}
            </th>
            <th scope="col" className="px-3 py-2">
              {REPORT_COPY.tableItemsHeader}
            </th>
          </tr>
        </thead>
        <tbody>
          {GROUPS.map((group) => (
            <GroupRow
              key={group}
              group={group}
              count={report.reviewTable[group]}
              items={mistakes.filter((item) => item.group === group)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What the teacher's "Daily Session Report" shows first: time, new words, points to practise and the table (FR-003). */
export function ReportReviewTable({ report }: { report: ReadySessionReport }) {
  const mistakes = report.reviewItems.filter((item) => item.kind === 'mistake');
  const stats = [
    {
      label: REPORT_COPY.practiceMinutesLabel,
      value: `${report.practiceMinutes} ${REPORT_COPY.minutesUnit}`,
    },
    { label: REPORT_COPY.newWordsLabel, value: String(report.vocabulary.length) },
    { label: REPORT_COPY.pointsLabel, value: String(report.pointsToPractise) },
  ];
  return (
    <section aria-labelledby="report-review-title" className="flex flex-col gap-3">
      <h2 id="report-review-title" className="text-xl font-semibold">
        {REPORT_COPY.reviewHeading}
      </h2>
      <dl data-testid="report-stats" className="grid grid-cols-3 gap-3">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="mt-1 text-base font-semibold">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <TableOrEmpty report={report} mistakes={mistakes} />
      {report.reviewItems.length > 0 ? (
        <div className="flex justify-end">
          <Link
            href="/review"
            data-testid="report-review-link"
            className="text-sm font-medium text-primary underline underline-offset-4 hover:opacity-80"
          >
            {REVIEW_COPY.reportLinkText}
          </Link>
        </div>
      ) : null}
    </section>
  );
}

function GroupRow({
  group,
  count,
  items,
}: {
  group: (typeof GROUPS)[number];
  count: number;
  items: readonly ReviewItem[];
}) {
  return (
    <tr data-testid={`review-row-${group}`} className="border-t align-top">
      <th scope="row" className="px-3 py-2 text-left font-medium">
        {REVIEW_GROUP_LABELS[group]}
      </th>
      <td data-testid={`review-count-${group}`} className="px-3 py-2 font-semibold">
        {count}
      </td>
      <td className="px-3 py-2">
        {items.length === 0 ? (
          <span className="text-muted-foreground">{REPORT_COPY.tableNoItems}</span>
        ) : (
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.itemKey} lang="en" className="break-words">
                <del className="text-destructive/80">{item.prompt}</del>
                {' → '}
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  {item.answer}
                </span>
              </li>
            ))}
          </ul>
        )}
      </td>
    </tr>
  );
}
