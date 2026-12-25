'use client';

import { useQuery } from '@tanstack/react-query';
import { Headphones } from 'lucide-react';
import Link from 'next/link';

import { CustomSentencePractice } from '@/components/pronunciation/custom-sentence-practice';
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
} from '@/lib/pronunciation/labels';
import { usePronunciationProgress } from '@/lib/pronunciation/use-pronunciation-progress';

/** The latest score as words as well as a number, so colour is never the only signal. */
function LatestBadge({ score }: { score: number | undefined }) {
  if (score === undefined) {
    return <span className="text-xs text-muted-foreground">{NOT_TRIED}</span>;
  }
  return (
    <span className="text-xs font-medium">
      {LATEST_SCORE}: {score}/100 · {scoreLabel(score).label}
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
  return (
    <li className="flex flex-col gap-2">
      <Link
        href={`/pronunciation/${category.id}`}
        className="flex flex-1 flex-col gap-2 rounded-xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span id={titleId} className="text-lg font-semibold">
          {category.nameVi}
        </span>
        <span className="text-sm text-muted-foreground">{category.descriptionVi}</span>
        <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="w-fit rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink">
            Âm {category.exampleSound}
          </span>
          <LatestBadge score={score} />
        </span>
      </Link>
      {hasPairs && (
        <Link
          href={`/pronunciation/${category.id}/listen`}
          aria-describedby={titleId}
          className={`${BUTTON} w-fit`}
        >
          <Headphones className="size-4" aria-hidden />
          {PAIRS_ENTRY}
        </Link>
      )}
    </li>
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
      {initialSentence && <CustomSentencePractice initialText={initialSentence} />}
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
