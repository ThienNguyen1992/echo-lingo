'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, Clock, Layers, Sparkles, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { MascotNote } from '@/components/mascot';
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
    {
      icon: Clock,
      label: REVIEW_COPY.summaryDueLabel,
      value: String(data.dueNow),
      testId: 'stat-due',
    },
    {
      icon: Sparkles,
      label: REVIEW_COPY.summaryNewLabel,
      value: String(data.newAvailable),
      testId: 'stat-new',
    },
    {
      icon: Layers,
      label: REVIEW_COPY.summaryTotalLabel,
      value: String(data.total),
      testId: 'stat-total',
    },
    {
      icon: CheckCircle2,
      label: REVIEW_COPY.summaryReviewedLabel,
      value: String(data.reviewedToday),
      testId: 'stat-reviewed',
    },
    {
      icon: TrendingUp,
      label: REVIEW_COPY.summaryRetentionLabel,
      value: retention,
      testId: 'stat-retention',
    },
    {
      icon: CalendarClock,
      label: REVIEW_COPY.summaryNextDueLabel,
      value: formatNextDue(data.nextDue),
      testId: 'stat-next-due',
    },
  ];
  return (
    <dl
      data-testid="review-summary-stats"
      className="rise-in-list grid grid-cols-2 gap-3 sm:grid-cols-3"
    >
      {cells.map(({ icon: Icon, label, value, testId }) => (
        <div key={testId} className="rounded-xl border bg-card p-4 shadow-sm">
          <dt className="flex items-center gap-2 text-xs text-muted-foreground">
            <Icon aria-hidden className="size-5 shrink-0 text-brand-ink" />
            {label}
          </dt>
          <dd data-testid={testId} className="mt-1 text-lg font-semibold">
            {value}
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
      <MascotNote mood="sleeping" data-testid="review-empty">
        <p className="font-medium">{REVIEW_COPY.noCardsTitle}</p>
        <p className="text-sm text-muted-foreground">{REVIEW_COPY.noCardsHint}</p>
        <Link
          href="/talk"
          className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          {REVIEW_COPY.talkAction}
        </Link>
      </MascotNote>
    );
  }
  return (
    <MascotNote mood="sleeping" data-testid="review-nothing-due">
      <p className="font-medium">{REVIEW_COPY.nothingDueTitle}</p>
      {data.nextDue ? (
        <p className="text-sm text-muted-foreground">
          {REVIEW_COPY.summaryNextDueLabel}: {formatNextDue(data.nextDue)}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">{REVIEW_COPY.nothingDueHint}</p>
    </MascotNote>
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
        <MascotNote mood="thinking" data-testid="review-summary-error">
          <p className="text-sm text-destructive">{REVIEW_COPY.summaryLoadError}</p>
          <button
            type="button"
            onClick={() => void summary.refetch()}
            className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            {REVIEW_COPY.retryLoadButton}
          </button>
        </MascotNote>
      ) : (
        <>
          <SummaryStats data={summary.data} />
          <HomeActions data={summary.data} onStart={() => setInRound(true)} />
        </>
      )}
    </section>
  );
}
