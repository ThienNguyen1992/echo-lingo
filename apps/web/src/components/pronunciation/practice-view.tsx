'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { ComparePanel } from '@/components/pronunciation/compare-panel';
import { HintsPanel } from '@/components/pronunciation/hints-panel';
import { ListenButtons } from '@/components/pronunciation/listen-buttons';
import { RecordControls } from '@/components/pronunciation/record-controls';
import { ScorePanel } from '@/components/pronunciation/score-panel';
import { SentenceWords } from '@/components/pronunciation/sentence-words';
import { WordPopover } from '@/components/pronunciation/word-popover';
import { ApiError } from '@/lib/api-client';
import { fetchCategories, fetchSentences } from '@/lib/pronunciation/api';
import type { PracticeCategory, PracticeSentence } from '@/lib/pronunciation/api';
import { GROUP_EMPTY, LOAD_FAILED, NOT_FOUND_CATEGORY } from '@/lib/pronunciation/labels';
import { loadState } from '@/lib/pronunciation/load-state';
import { useAttempt } from '@/lib/pronunciation/use-attempt';
import { useModelAudio } from '@/lib/pronunciation/use-model-audio';

const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined);
const noRetryOn404 = (count: number, error: unknown) => statusOf(error) !== 404 && count < 2;

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-xl border bg-card p-4 text-sm">
      {text}
    </p>
  );
}

/**
 * T033/T034: loads a sound group and shows its first sentence. A group that does not exist gets a
 * Vietnamese notice and a way back, never a blank page.
 */
export function PracticeView({ categoryId }: { categoryId: string }) {
  const categories = useQuery({
    queryKey: ['pronunciation', 'categories'],
    queryFn: fetchCategories,
  });
  const sentences = useQuery({
    queryKey: ['pronunciation', 'sentences', categoryId],
    queryFn: () => fetchSentences(categoryId),
    retry: noRetryOn404,
  });
  const state = loadState(
    categoryId,
    { ...categories, errorStatus: statusOf(categories.error) },
    { ...sentences, errorStatus: statusOf(sentences.error) },
  );

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-8">
      <Link href="/pronunciation" className="w-fit text-sm text-muted-foreground hover:underline">
        ← Tất cả nhóm âm
      </Link>
      {state.kind === 'missing' && <Notice text={NOT_FOUND_CATEGORY} />}
      {state.kind === 'failed' && <Notice text={LOAD_FAILED} />}
      {state.kind === 'empty' && <Notice text={GROUP_EMPTY} />}
      {state.kind === 'loading' && <Notice text="Đang tải bài luyện…" />}
      {state.kind === 'ready' && (
        <SentencePractice
          key={state.sentence.id}
          category={state.category}
          categories={categories.data ?? []}
          sentence={state.sentence}
        />
      )}
    </section>
  );
}

function SentencePractice({
  category,
  categories,
  sentence,
}: {
  category: PracticeCategory;
  categories: PracticeCategory[];
  sentence: PracticeSentence;
}) {
  const model = useModelAudio(sentence.text);
  const attempt = useAttempt(sentence.id, model.stop);
  const [selected, setSelected] = useState<number | null>(null);
  const { result } = attempt;
  const words = result && result.quality !== 'unusable' ? result.words : undefined;
  const picked = selected === null ? undefined : words?.[selected];

  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium text-muted-foreground">
          {category.nameVi} · âm {category.exampleSound}
        </p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{sentence.text}</h1>
        <p aria-label="Phiên âm của câu" className="text-sm text-muted-foreground">
          {sentence.words.map((word) => `/${word.ipa}/`).join(' ')}
        </p>
      </header>
      <ListenButtons
        state={model.state}
        speed={model.speed}
        onPlay={(speed) => void model.play(speed)}
      />
      <SentenceWords
        words={sentence.words}
        results={words}
        selected={selected}
        onSelect={setSelected}
      />
      {picked && <WordPopover key={picked.index} word={picked} onClose={() => setSelected(null)} />}
      <RecordControls attempt={attempt} />
      {result && <ScorePanel result={result} />}
      {result && (
        <ComparePanel
          result={result}
          ownUrl={attempt.ownUrl}
          ensureModel={() => model.ensure('normal')}
        />
      )}
      {result && (
        <HintsPanel
          result={result}
          categories={categories}
          words={sentence.words.map((word) => word.text)}
        />
      )}
    </article>
  );
}
