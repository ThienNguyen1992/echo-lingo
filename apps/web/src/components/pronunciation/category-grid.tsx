'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Grid3x3, Headphones } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';

import { CustomSentencePractice } from '@/components/pronunciation/custom-sentence-practice';
import { MouthSvg } from '@/components/pronunciation/mouth-animation';
import { BUTTON } from '@/components/pronunciation/styles';
import { fetchCategories, fetchPairs } from '@/lib/pronunciation/api';
import type { PracticeCategory } from '@/lib/pronunciation/api';
import {
  CATEGORIES_INTRO,
  LATEST_SCORE,
  LOAD_FAILED,
  NOT_TRIED,
  PAIRS_ENTRY,
  scoreLabel,
  SOUNDS_INTRO,
  SOUNDS_TITLE,
} from '@/lib/pronunciation/labels';
import type { ScoreTone } from '@/lib/pronunciation/labels';
import { GROUP_SOUNDS, mouthPlan } from '@/lib/pronunciation/mouth';
import { usePronunciationProgress } from '@/lib/pronunciation/use-pronunciation-progress';
import { cn } from '@/lib/utils';

const RING_RADIUS = 14;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const TONE_STROKE: Record<ScoreTone, string> = {
  good: 'stroke-emerald-600 dark:stroke-emerald-400',
  fair: 'stroke-amber-500 dark:stroke-amber-400',
  low: 'stroke-red-600 dark:stroke-red-400',
};

function ScoreRing({ score, tone }: { score: number; tone: ScoreTone }) {
  return (
    <span aria-hidden className="relative grid size-9 shrink-0 place-items-center">
      <svg viewBox="0 0 36 36" className="size-full -rotate-90">
        <circle
          cx="18"
          cy="18"
          r={RING_RADIUS}
          className="fill-none stroke-muted"
          strokeWidth="3"
        />
        <circle
          cx="18"
          cy="18"
          r={RING_RADIUS}
          className={cn('draw-ring fill-none', TONE_STROKE[tone])}
          style={{ '--ring-length': RING_CIRCUMFERENCE } as CSSProperties}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - score / 100)}
        />
      </svg>
      <span className="absolute text-[11px] font-bold tabular-nums">{score}</span>
    </span>
  );
}

/** The latest score as words as well as a ring and number, so colour is never the only signal. */
function LatestBadge({ score }: { score: number | undefined }) {
  if (score === undefined) {
    return <span className="text-xs text-muted-foreground">{NOT_TRIED}</span>;
  }
  const { label, tone } = scoreLabel(score);
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium">
      <ScoreRing score={score} tone={tone} />
      <span>
        {LATEST_SCORE}: {score}/100 · {label}
      </span>
    </span>
  );
}

function Card({
  category,
  score,
  hasPairs,
}: {
  category: PracticeCategory;
  score: number | undefined;
  hasPairs: boolean;
}) {
  const titleId = `pronunciation-card-${category.id}`;
  const firstSound = GROUP_SOUNDS[category.id]?.[0];
  const plan = firstSound ? mouthPlan(firstSound) : undefined;
  return (
    <li className="flex flex-col rounded-xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
      <Link
        href={`/pronunciation/${category.id}`}
        className="flex flex-1 flex-col gap-3 rounded-xl p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 flex-col gap-1.5">
            <span id={titleId} className="text-lg font-semibold">
              {category.nameVi}
            </span>
            <span className="text-sm text-muted-foreground">{category.descriptionVi}</span>
          </span>
          {plan && (
            <span className="size-14 shrink-0 overflow-hidden rounded-xl border bg-[#fff8ee]">
              <MouthSvg plan={plan} moving={false} className="size-full" />
            </span>
          )}
        </span>
        <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="w-fit rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink">
            Âm {category.exampleSound}
          </span>
          <LatestBadge score={score} />
        </span>
      </Link>
      {hasPairs && (
        <div className="border-t px-5 py-3">
          <Link
            href={`/pronunciation/${category.id}/listen`}
            aria-describedby={titleId}
            className={`${BUTTON} w-fit`}
          >
            <Headphones className="size-4" aria-hidden />
            {PAIRS_ENTRY}
          </Link>
        </div>
      )}
    </li>
  );
}

/** The way into the sound chart, above everything else on the page. */
function SoundChartEntry() {
  return (
    <Link
      href="/pronunciation/sounds"
      className="flex items-center gap-4 rounded-xl border-2 border-primary bg-brand-soft p-5 text-brand-ink transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <Grid3x3 className="size-8 shrink-0" aria-hidden />
      <span className="flex flex-col gap-1">
        <span className="text-lg font-semibold">{SOUNDS_TITLE}</span>
        <span className="text-sm">{SOUNDS_INTRO}</span>
      </span>
      <ArrowRight className="ml-auto size-5 shrink-0" aria-hidden />
    </Link>
  );
}

/**
 * T066: the sound groups as cards (name, description, example sound, latest score). Each card is
 * one link, so Tab and Enter work. A failing score read only hides the scores.
 */
export function CategoryGrid({ initialSentence }: { initialSentence?: string | null }) {
  const categories = useQuery({
    queryKey: ['pronunciation', 'categories'],
    queryFn: fetchCategories,
  });
  const scores = usePronunciationProgress();
  // Only the groups that have pairs get the "Hear and choose" entry; a failed read hides it.
  const pairs = useQuery({
    queryKey: ['pronunciation', 'pairs'],
    queryFn: () => fetchPairs(),
    retry: 1,
  });
  const withPairs = new Set(pairs.data?.map((pair) => pair.category));
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Phát âm</h1>
        <p className="text-muted-foreground">{CATEGORIES_INTRO}</p>
      </header>
      <SoundChartEntry />
      <CustomSentencePractice
        initialText={initialSentence ?? ''}
        categories={categories.data ?? []}
      />
      {categories.isError && (
        <p role="status" className="rounded-xl border bg-card p-4 text-sm">
          {LOAD_FAILED}
        </p>
      )}
      {categories.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang tải…
        </p>
      )}
      <ul aria-label="Các nhóm âm" className="grid gap-4 sm:grid-cols-2">
        {categories.data?.map((category) => (
          <Card
            key={category.id}
            category={category}
            score={scores[category.id]}
            hasPairs={withPairs.has(category.id)}
          />
        ))}
      </ul>
    </section>
  );
}
