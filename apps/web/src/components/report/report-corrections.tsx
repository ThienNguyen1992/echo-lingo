'use client';

import { AudioLines, MessageSquareQuote, SpellCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { CORRECTION_KIND_LABELS, REPORT_COPY } from '@/lib/report/copy';
import {
  CORRECTION_FILTER_OPTIONS,
  countCorrectionsByType,
  filterCorrections,
} from '@/lib/report/filter';
import type { CorrectionFilter, ReportMistakeType } from '@/lib/report/filter';
import { buildPronunciationPracticeUrl } from '@/lib/report/pronunciation-link';
import type { ReportCorrection } from '@/lib/report/report-api';
import { cn } from '@/lib/utils';

const CORRECTION_ICONS: Record<ReportMistakeType, LucideIcon> = {
  grammar: SpellCheck,
  wording: MessageSquareQuote,
  pronunciation: AudioLines,
};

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
            {CORRECTION_FILTER_OPTIONS.map((option) => {
              const OptionIcon = option === 'all' ? null : CORRECTION_ICONS[option];
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={filter === option}
                  onClick={() => setFilter(option)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    filter === option
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'bg-card hover:bg-accent',
                  )}
                >
                  {OptionIcon && <OptionIcon aria-hidden className="size-3.5 shrink-0" />}
                  {filterLabel(option)} ({counts[option]})
                </button>
              );
            })}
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
  const Icon = CORRECTION_ICONS[item.type];
  // A word said unclearly has nothing to cross out: it is the same word before and after.
  const oneWord = item.type === 'pronunciation' && item.original === item.corrected;
  return (
    <li data-testid="report-correction-item" className="rounded-xl border bg-card p-4 text-sm">
      <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium">
        <Icon aria-hidden className="size-3.5 shrink-0 text-brand-ink" />
        {CORRECTION_KIND_LABELS[item.type]}
      </span>
      <dl className="mt-2 flex flex-col gap-1.5">
        {!oneWord && (
          <Line label={REPORT_COPY.originalLabel}>
            <del
              lang="en"
              data-testid="report-original"
              className="break-words text-destructive/80 line-through"
            >
              {item.original}
            </del>
          </Line>
        )}
        <Line label={oneWord ? REPORT_COPY.wordLabel : REPORT_COPY.correctedLabel}>
          <span
            lang="en"
            data-testid="report-corrected"
            className="break-words font-medium text-emerald-700 dark:text-emerald-400"
          >
            {item.corrected}
          </span>
        </Line>
        <Line label={REPORT_COPY.explanationLabel}>
          <span lang="vi" className="break-words">
            {item.explanationVi}
          </span>
        </Line>
      </dl>
      {practiceHref && (
        <div className="mt-3">
          <Link
            href={practiceHref}
            data-testid="practice-sentence-link"
            className="inline-flex items-center rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            {oneWord ? REPORT_COPY.practiceWord : REPORT_COPY.practicePronunciation}
          </Link>
        </div>
      )}
    </li>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="shrink-0 font-medium text-muted-foreground sm:w-24">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
