'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { ReviewRound } from '@/components/review/review-round';
import { REVIEW_COPY } from '@/lib/review/copy';
import { getReviewSummary, reviewSummaryKey } from '@/lib/review/review-api';
import type { ReviewSummary } from '@/lib/review/review-api';

function formatNextDue(iso: string | null): string {
  if (!iso) return REVIEW_COPY.summaryNoRetention;
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(iso));
}

function SummaryStats({ data }: { data: ReviewSummary }) {
  const retention =
    data.retention30d === null
      ? REVIEW_COPY.summaryNoRetention
      : `${Math.round(data.retention30d * 100)}%`;
  const cells = [
    { label: REVIEW_COPY.summaryDueLabel, value: String(data.dueNow), testId: 'stat-due' },
    { label: REVIEW_COPY.summaryNewLabel, value: String(data.newAvailable), testId: 'stat-new' },
    { label: REVIEW_COPY.summaryTotalLabel, value: String(data.total), testId: 'stat-total' },
    {
      label: REVIEW_COPY.summaryReviewedLabel,
      value: String(data.reviewedToday),
      testId: 'stat-reviewed',
    },
    { label: REVIEW_COPY.summaryRetentionLabel, value: retention, testId: 'stat-retention' },
    {
      label: REVIEW_COPY.summaryNextDueLabel,
      value: formatNextDue(data.nextDue),
      testId: 'stat-next-due',
    },
  ];
  return (
    <dl data-testid="review-summary-stats" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {cells.map((cell) => (
        <div key={cell.testId} className="rounded-xl border bg-card p-4 shadow-sm">
          <dt className="text-xs text-muted-foreground">{cell.label}</dt>
          <dd data-testid={cell.testId} className="mt-1 text-lg font-semibold">
            {cell.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function HomeActions({ data, onStart }: { data: ReviewSummary; onStart: () => void }) {
  if (data.dueNow > 0 || data.newAvailable > 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border bg-card p-6 shadow-sm">
        <button
          type="button"
          data-testid="start-review-btn"
          onClick={onStart}
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
        >
          {REVIEW_COPY.startButton}
        </button>
      </div>
    );
  }
  if (data.total === 0) {
    return (
      <div
        data-testid="review-empty"
        className="flex flex-col gap-3 rounded-2xl border bg-card p-6"
      >
        <p className="font-medium">{REVIEW_COPY.noCardsTitle}</p>
        <p className="text-sm text-muted-foreground">{REVIEW_COPY.noCardsHint}</p>
        <div>
          <Link
            href="/talk"
            className="inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            {REVIEW_COPY.talkAction}
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div
      data-testid="review-nothing-due"
      className="flex flex-col gap-2 rounded-2xl border bg-card p-6"
    >
      <p className="font-medium">{REVIEW_COPY.nothingDueTitle}</p>
      {data.nextDue ? (
        <p className="text-sm text-muted-foreground">
          {REVIEW_COPY.summaryNextDueLabel}: {formatNextDue(data.nextDue)}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">{REVIEW_COPY.nothingDueHint}</p>
    </div>
  );
}

/** Spaced-review landing screen: summary metrics, empty/due states, and starting a round (T016). */
export function ReviewHome() {
  const queryClient = useQueryClient();
  const [inRound, setInRound] = useState(false);
  const summary = useQuery({
    queryKey: reviewSummaryKey,
    queryFn: getReviewSummary,
    retry: false,
  });

  if (inRound) {
    return (
      <ReviewRound
        onExit={() => {
          setInRound(false);
          void queryClient.invalidateQueries({ queryKey: reviewSummaryKey });
        }}
      />
    );
  }

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-8 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{REVIEW_COPY.pageTitle}</h1>
        <p className="text-muted-foreground">{REVIEW_COPY.pageSubtitle}</p>
      </header>
      {summary.isPending ? (
        <div role="status" className="h-36 animate-pulse rounded-2xl border bg-card" />
      ) : summary.isError ? (
        <div
          data-testid="review-summary-error"
          className="flex flex-col gap-3 rounded-2xl border border-destructive/40 bg-card p-6"
        >
          <p className="text-sm text-destructive">{REVIEW_COPY.summaryLoadError}</p>
          <div>
            <button
              type="button"
              onClick={() => void summary.refetch()}
              className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              {REVIEW_COPY.retryLoadButton}
            </button>
          </div>
        </div>
      ) : (
        <>
          <SummaryStats data={summary.data} />
          <HomeActions data={summary.data} onStart={() => setInRound(true)} />
        </>
      )}
    </section>
  );
}
