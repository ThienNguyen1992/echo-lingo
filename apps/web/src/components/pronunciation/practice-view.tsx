'use client';

import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { AttemptsList } from '@/components/pronunciation/attempts-list';
import { ComparePanel } from '@/components/pronunciation/compare-panel';
import { HintsPanel } from '@/components/pronunciation/hints-panel';
import { ListenButtons } from '@/components/pronunciation/listen-buttons';
import { MisheardCard } from '@/components/pronunciation/misheard-card';
import { RecordControls } from '@/components/pronunciation/record-controls';
import { ScorePanel } from '@/components/pronunciation/score-panel';
import { SentenceNav } from '@/components/pronunciation/sentence-nav';
import { SentenceWords } from '@/components/pronunciation/sentence-words';
import { BUTTON } from '@/components/pronunciation/styles';
import { WordPopover } from '@/components/pronunciation/word-popover';
import { ApiError } from '@/lib/api-client';
import { fetchCategories, fetchSentences } from '@/lib/pronunciation/api';
import type { AssessmentResult, PracticeCategory, PracticeSentence } from '@/lib/pronunciation/api';
import {
  GROUP_EMPTY,
  LOAD_FAILED,
  NOT_FOUND_CATEGORY,
  TRY_AGAIN,
} from '@/lib/pronunciation/labels';
import { loadState } from '@/lib/pronunciation/load-state';
import { useAttempt } from '@/lib/pronunciation/use-attempt';
import { useAttempts } from '@/lib/pronunciation/use-attempts';
import { useModelAudio } from '@/lib/pronunciation/use-model-audio';

const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined);
const noRetryOn404 = (count: number, error: unknown) => statusOf(error) !== 404 && count < 2;

export function Notice({ text }: { text: string }) {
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
  const [index, setIndex] = useState(0);
  const { attempts, record } = useAttempts();
  const list = sentences.data ?? [];
  const state = loadState(
    categoryId,
    { ...categories, errorStatus: statusOf(categories.error) },
    { ...sentences, errorStatus: statusOf(sentences.error) },
    index,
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
        <>
          <SentenceNav count={list.length} index={index} onGo={setIndex} />
          <SentencePractice
            key={state.sentence.id}
            category={state.category}
            categories={categories.data ?? []}
            sentence={state.sentence}
            onScored={record}
          />
          <AttemptsList
            attempts={attempts}
            placeOf={(id) => list.findIndex((sentence) => sentence.id === id) + 1}
          />
        </>
      )}
    </section>
  );
}

type Attempt = ReturnType<typeof useAttempt>;
type Model = ReturnType<typeof useModelAudio>;

/** Everything shown once a recording has been scored, with the way to try the sentence again. */
function Outcome({
  result,
  categories,
  sentence,
  attempt,
  model,
}: {
  result: AssessmentResult;
  categories: PracticeCategory[];
  sentence: PracticeSentence;
  attempt: Attempt;
  model: Model;
}) {
  return (
    <>
      <ScorePanel result={result} />
      <MisheardCard items={result.misheard} />
      <button
        type="button"
        className={`${BUTTON} w-fit`}
        onClick={() => {
          model.stop();
          attempt.forget();
        }}
      >
        <RotateCcw className="size-4" aria-hidden />
        {TRY_AGAIN}
      </button>
      <ComparePanel
        result={result}
        ownUrl={attempt.ownUrl}
        ensureModel={() => model.ensure('normal')}
      />
      <HintsPanel
        result={result}
        categories={categories}
        words={sentence.words.map((word) => word.text)}
      />
    </>
  );
}

export function SentencePractice({
  category,
  categories,
  sentence,
  onScored,
}: {
  category: PracticeCategory;
  categories: PracticeCategory[];
  sentence: PracticeSentence;
  onScored(sentenceId: string, result: AssessmentResult): void;
}) {
  const model = useModelAudio(sentence.text);
  const attempt = useAttempt(sentence.id, model.stop);
  const [selected, setSelected] = useState<number | null>(null);
  const { result } = attempt;
  useEffect(() => {
    if (result) onScored(sentence.id, result);
  }, [result, onScored, sentence.id]);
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
      {result && (
        <Outcome
          result={result}
          categories={categories}
          sentence={sentence}
          attempt={attempt}
          model={model}
        />
      )}
    </article>
  );
}
