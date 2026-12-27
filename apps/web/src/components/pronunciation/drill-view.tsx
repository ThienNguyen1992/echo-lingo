'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { AttemptsList } from '@/components/pronunciation/attempts-list';
import { Notice, SentencePractice } from '@/components/pronunciation/practice-view';
import { SentenceNav } from '@/components/pronunciation/sentence-nav';
import { fetchCategories, fetchSentences } from '@/lib/pronunciation/api';
import type { PracticeCategory, PracticeSentence } from '@/lib/pronunciation/api';
import { pickDrill } from '@/lib/pronunciation/drill';
import { BACK_TO_SOUNDS, DRILL_EMPTY, drillTitle, LOAD_FAILED } from '@/lib/pronunciation/labels';
import { useAttempts } from '@/lib/pronunciation/use-attempts';

/** The chosen sentences, one at a time, as in a sound group. */
function Drill({ list, categories }: { list: PracticeSentence[]; categories: PracticeCategory[] }) {
  const [index, setIndex] = useState(0);
  const { attempts, record } = useAttempts();
  const sentence = list[index];
  const category = categories.find((item) => item.id === sentence?.category);
  if (!sentence || !category) return <Notice text={DRILL_EMPTY} />;
  return (
    <>
      <SentenceNav count={list.length} index={index} onGo={setIndex} />
      <SentencePractice
        key={sentence.id}
        category={category}
        categories={categories}
        sentence={sentence}
        onScored={record}
      />
      <AttemptsList
        attempts={attempts}
        placeOf={(id) => list.findIndex((item) => item.id === id) + 1}
      />
    </>
  );
}

/** A short practice of the sentences that say the asked sounds most. */
export function DrillView({ sounds }: { sounds: string[] }) {
  const categories = useQuery({
    queryKey: ['pronunciation', 'categories'],
    queryFn: fetchCategories,
  });
  const sentences = useQuery({
    queryKey: ['pronunciation', 'sentences'],
    queryFn: () => fetchSentences(),
  });

  function body() {
    if (categories.isError || sentences.isError) return <Notice text={LOAD_FAILED} />;
    if (!categories.data || !sentences.data) return <Notice text="Đang tải bài luyện…" />;
    return <Drill list={pickDrill(sentences.data, sounds)} categories={categories.data} />;
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-8">
      <Link
        href="/pronunciation/sounds"
        className="w-fit text-sm text-muted-foreground hover:underline"
      >
        ← {BACK_TO_SOUNDS}
      </Link>
      {sounds.length > 0 && <p className="text-lg font-semibold">{drillTitle(sounds)}</p>}
      {body()}
    </section>
  );
}
