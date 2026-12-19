'use client';

import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import Link from 'next/link';

import { REVIEW_COPY } from '@/lib/review/copy';
import { getReviewSummary, reviewSummaryKey } from '@/lib/review/review-api';

/** Home-page reminder card for spaced-review flashcards; hides silently on error (FR-015, FR-019). */
export function DueCard() {
  const summary = useQuery({
    queryKey: reviewSummaryKey,
    queryFn: getReviewSummary,
    retry: false,
    staleTime: 30_000,
  });
  if (summary.isPending || summary.isError || !summary.data) return null;

  const { dueNow, newAvailable, total } = summary.data;
  const actionable = dueNow > 0 || newAvailable > 0;
  return (
    <section
      data-testid="dashboard-due-card"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
          <RotateCcw aria-hidden className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold">{REVIEW_COPY.homeCardTitle}</h2>
          {total === 0 ? (
            <p className="text-sm text-muted-foreground">{REVIEW_COPY.homeCardEmpty}</p>
          ) : actionable ? (
            <p className="text-sm text-muted-foreground">
              {dueNow} thẻ cần ôn ngay · {newAvailable} thẻ mới hôm nay
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">{REVIEW_COPY.homeCardWaiting}</p>
          )}
        </div>
      </div>
      {actionable ? (
        <Link
          href="/review"
          data-testid="dashboard-due-start"
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
        >
          {REVIEW_COPY.homeCardStart}
        </Link>
      ) : null}
    </section>
  );
}
