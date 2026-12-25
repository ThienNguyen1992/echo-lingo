'use client';

import { useQuery } from '@tanstack/react-query';
import { Target } from 'lucide-react';
import Link from 'next/link';

import { WEAKNESS_COPY, cardSummary } from '@/lib/weakness/copy';
import { getWeaknesses, weaknessesKey } from '@/lib/weakness/weakness-api';

/**
 * Dashboard link to the Weaknesses page. Always shown, also with no history (FR-011): the count
 * is a bonus, so a failed or slow request still leaves the link.
 */
export function WeaknessCard() {
  const profile = useQuery({
    queryKey: weaknessesKey,
    queryFn: getWeaknesses,
    retry: false,
    staleTime: 30_000,
  });
  const text =
    profile.data && profile.data.status === 'ok'
      ? cardSummary(profile.data.weaknesses.length)
      : WEAKNESS_COPY.cardNoHistory;

  return (
    <section
      data-testid="dashboard-weakness-card"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
          <Target aria-hidden className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold">{WEAKNESS_COPY.cardTitle}</h2>
          <p className="text-sm text-muted-foreground">{text}</p>
        </div>
      </div>
      <Link
        href="/weaknesses"
        data-testid="dashboard-weakness-open"
        className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
      >
        {WEAKNESS_COPY.cardOpen}
      </Link>
    </section>
  );
}
