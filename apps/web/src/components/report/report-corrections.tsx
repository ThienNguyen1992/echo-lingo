'use client';

import Link from 'next/link';
import { useState } from 'react';

import { CORRECTION_KIND_LABELS, REPORT_COPY } from '@/lib/report/copy';
import {
  CORRECTION_FILTER_OPTIONS,
  countCorrectionsByType,
  filterCorrections,
} from '@/lib/report/filter';
import type { CorrectionFilter } from '@/lib/report/filter';
import { buildPronunciationPracticeUrl } from '@/lib/report/pronunciation-link';
import type { ReportCorrection } from '@/lib/report/report-api';
import { cn } from '@/lib/utils';

function filterLabel(option: CorrectionFilter): string {
  return option === 'all' ? REPORT_COPY.filterAll : CORRECTION_KIND_LABELS[option];
}

/** Report mistake list with type filter pills; plain text only (FB-18). */
export function ReportCorrections({ items }: { items: readonly ReportCorrection[] }) {
  const [filter, setFilter] = useState<CorrectionFilter>('all');
  const counts = countCorrectionsByType(items);
  const visible = filterCorrections(items, filter);

  return (
    <section aria-labelledby="report-corrections-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="report-corrections-title" className="text-xl font-semibold">
          {REPORT_COPY.correctionsHeading}
        </h2>
        {items.length > 0 && (
          <div
            role="group"
            aria-label={REPORT_COPY.correctionsFilterLabel}
            className="flex flex-wrap gap-1.5"
          >
            {CORRECTION_FILTER_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  filter === option
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card hover:bg-accent',
                )}
              >
                {filterLabel(option)} ({counts[option]})
              </button>
            ))}
          </div>
        )}
      </div>
      <CorrectionsBody total={items.length} visible={visible} />
    </section>
  );
}

function CorrectionsBody({
  total,
  visible,
}: {
  total: number;
  visible: readonly ReportCorrection[];
}) {
  if (total === 0) {
    return (
      <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        {REPORT_COPY.correctionsEmpty}
      </p>
    );
  }
  if (visible.length === 0) {
    return (
      <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        {REPORT_COPY.filteredEmpty}
      </p>
    );
  }
  return (
    <ul data-testid="report-corrections-list" className="flex flex-col gap-3">
      {visible.map((item, index) => (
        <CorrectionItem key={`${item.type}-${index}-${item.original}`} item={item} />
      ))}
    </ul>
  );
}

function CorrectionItem({ item }: { item: ReportCorrection }) {
  const practiceHref = buildPronunciationPracticeUrl(item.corrected);
  return (
    <li data-testid="report-correction-item" className="rounded-xl border bg-card p-4 text-sm">
      <span className="inline-block rounded-full border px-2 py-0.5 text-xs">
        {CORRECTION_KIND_LABELS[item.type]}
      </span>
      <dl className="mt-2 flex flex-col gap-1.5">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
          <dt className="shrink-0 font-medium text-muted-foreground sm:w-24">
            {REPORT_COPY.originalLabel}
          </dt>
          <dd lang="en">
            <del
              data-testid="report-original"
              className="break-words text-destructive/80 line-through"
            >
              {item.original}
            </del>
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
          <dt className="shrink-0 font-medium text-muted-foreground sm:w-24">
            {REPORT_COPY.correctedLabel}
          </dt>
          <dd
            lang="en"
            data-testid="report-corrected"
            className="break-words font-medium text-emerald-700 dark:text-emerald-400"
          >
            {item.corrected}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
          <dt className="shrink-0 font-medium text-muted-foreground sm:w-24">
            {REPORT_COPY.explanationLabel}
          </dt>
          <dd lang="vi" className="break-words">
            {item.explanationVi}
          </dd>
        </div>
      </dl>
      {practiceHref && (
        <div className="mt-3">
          <Link
            href={practiceHref}
            data-testid="practice-sentence-link"
            className="inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            {REPORT_COPY.practicePronunciation}
          </Link>
        </div>
      )}
    </li>
  );
}
