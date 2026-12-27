'use client';

import { VOICE_IDS } from '@echo-lingo/contracts';
import type { VoiceId } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, Volume2, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { BUTTON } from '@/components/pronunciation/styles';
import { ApiError } from '@/lib/api-client';
import { fetchCategories, fetchPairs, MODEL_VOICE } from '@/lib/pronunciation/api';
import type { MinimalPair, PairWord } from '@/lib/pronunciation/api';
import {
  LOAD_FAILED,
  MODEL_UNAVAILABLE,
  NOT_FOUND_CATEGORY,
  PAIRS_INTRO,
  PAIRS_NEXT,
  PAIRS_NONE,
  PAIRS_PLAY,
  PAIRS_PLAY_FIRST,
  PAIRS_PRACTISE,
  PAIRS_QUESTION,
  PAIRS_RIGHT,
  PAIRS_TITLE,
  pairsScore,
  pairsWrong,
} from '@/lib/pronunciation/labels';
import { choose, isRight, nextTurn, startRound } from '@/lib/pronunciation/pair-round';
import type { Round, Side, Turn as PairTurn } from '@/lib/pronunciation/pair-round';
import { useModelAudio } from '@/lib/pronunciation/use-model-audio';

type Model = ReturnType<typeof useModelAudio>;
type ChoiceState = 'open' | 'right' | 'wrong' | 'missed';
const SIDES: readonly Side[] = ['a', 'b'];
const randomVoice = (): VoiceId =>
  VOICE_IDS[Math.floor(Math.random() * VOICE_IDS.length)] ?? MODEL_VOICE;
// Read alone, some voices say "think" like "sink"; at the end of a sentence all of them are clear.
const spoken = (word: PairWord) => `Say the word ${word.text}.`;
const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined);

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-xl border bg-card p-4 text-sm">
      {text}
    </p>
  );
}

/** One word of the pair as a choice: its text, sounds and Vietnamese meaning. */
function Choice({
  word,
  state,
  disabled,
  onPick,
}: {
  word: PairWord;
  state: ChoiceState;
  disabled: boolean;
  onPick(): void;
}) {
  const tone = {
    open: 'bg-card hover:bg-accent',
    right:
      'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100',
    wrong: 'border-2 border-red-600 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100',
    missed: 'border-dashed border-emerald-600 bg-card',
  }[state];
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      aria-label={`${word.text}, /${word.ipa}/, ${word.meaningVi}`}
      data-state={state}
      className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-left disabled:cursor-default ${tone}`}
    >
      <span className="text-xl font-semibold">{word.text}</span>
      <span className="text-sm text-muted-foreground">/{word.ipa}/</span>
      <span className="text-sm">{word.meaningVi}</span>
    </button>
  );
}

function PlayButton({ model, label }: { model: Model; label: string }) {
  return (
    <button
      type="button"
      className={BUTTON}
      onClick={() => void model.play('normal')}
      disabled={model.state === 'loading'}
    >
      {model.state === 'loading' ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Volume2 className="size-4" aria-hidden />
      )}
      {label}
    </button>
  );
}

function ReplayButton({ word, voice }: { word: PairWord; voice: VoiceId }) {
  return <PlayButton model={useModelAudio(spoken(word), voice)} label={`Nghe lại ${word.text}`} />;
}

function Feedback({
  pair,
  round,
  voice,
}: {
  pair: MinimalPair;
  round: Round<MinimalPair>;
  voice: VoiceId;
}) {
  const { turn } = round;
  const right = isRight(turn);
  const Icon = right ? Check : X;
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 font-semibold">
        <Icon className="size-5" aria-hidden />
        {right ? PAIRS_RIGHT : pairsWrong(pair[turn.played].text)}
      </p>
      <div className="flex flex-wrap gap-2">
        {SIDES.map((side) => (
          <ReplayButton key={side} word={pair[side]} voice={voice} />
        ))}
      </div>
    </div>
  );
}

function stateOf(turn: PairTurn, side: Side): ChoiceState {
  if (turn.answered === null) return 'open';
  if (side === turn.played) return side === turn.answered ? 'right' : 'missed';
  return side === turn.answered ? 'wrong' : 'open';
}

function Choices({
  turn,
  disabled,
  onChoose,
}: {
  turn: PairTurn<MinimalPair>;
  disabled: boolean;
  onChoose(side: Side): void;
}) {
  return (
    <div role="group" aria-label={PAIRS_QUESTION} className="grid gap-3 sm:grid-cols-2">
      {SIDES.map((side) => (
        <Choice
          key={side}
          word={turn.pair[side]}
          state={stateOf(turn, side)}
          disabled={disabled}
          onPick={() => onChoose(side)}
        />
      ))}
    </div>
  );
}

/** The word that is played: the sound, and the choices once it has been heard. */
function TurnView({
  round,
  categoryId,
  onChoose,
  onNext,
}: {
  round: Round<MinimalPair>;
  categoryId: string;
  onChoose(side: Side): void;
  onNext(): void;
}) {
  const { turn } = round;
  const { pair } = turn;
  // Many voices train the ear for the sound itself (docs/pedagogy.md, 5). One voice per turn, replays
  // included, so the two words differ only in the sound.
  const [voice] = useState(randomVoice);
  const model = useModelAudio(spoken(pair[turn.played]), voice);
  const [heard, setHeard] = useState(false);
  useEffect(() => {
    if (model.state === 'playing') setHeard(true);
  }, [model.state]);
  const answered = turn.answered !== null;

  return (
    <article data-pair-id={pair.id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <PlayButton model={model} label={PAIRS_PLAY} />
        <p className="text-sm text-muted-foreground">{PAIRS_QUESTION}</p>
      </div>
      {model.state === 'failed' && <Notice text={MODEL_UNAVAILABLE} />}
      {!heard && !answered && model.state !== 'failed' && (
        <p className="text-sm text-muted-foreground">{PAIRS_PLAY_FIRST}</p>
      )}
      <Choices turn={turn} disabled={answered || !heard} onChoose={onChoose} />
      {answered && <Feedback pair={pair} round={round} voice={voice} />}
      {answered && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} onClick={onNext}>
            {PAIRS_NEXT}
          </button>
          <Link href={`/pronunciation/${categoryId}`} className={BUTTON}>
            {PAIRS_PRACTISE}
          </Link>
        </div>
      )}
    </article>
  );
}

/**
 * T083: "Hear and choose" for one group. One word of a random pair is played, the learner picks
 * which of the two they heard and is told at once; both words can be replayed. The right-answer
 * count lives in this component only: nothing is stored or sent (spec FR-022).
 */
export function PairTrainer({ categoryId }: { categoryId: string }) {
  const categories = useQuery({
    queryKey: ['pronunciation', 'categories'],
    queryFn: fetchCategories,
  });
  const pairs = useQuery({
    queryKey: ['pronunciation', 'pairs', categoryId],
    queryFn: () => fetchPairs(categoryId),
    retry: (count, error) => statusOf(error) !== 404 && count < 2,
  });
  const list = pairs.data;
  const [round, setRound] = useState<Round<MinimalPair> | null>(null);
  useEffect(() => {
    if (list && list.length > 0) setRound((current) => current ?? startRound(list));
  }, [list]);
  const category = categories.data?.find((item) => item.id === categoryId);

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-8">
      <Link href="/pronunciation" className="w-fit text-sm text-muted-foreground hover:underline">
        ← Tất cả nhóm âm
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {PAIRS_TITLE}
          {category && ` · ${category.nameVi}`}
        </h1>
        <p className="text-sm text-muted-foreground">{PAIRS_INTRO}</p>
      </header>
      {pairs.isPending && <Notice text="Đang tải bài nghe…" />}
      {pairs.isError && (
        <Notice text={statusOf(pairs.error) === 404 ? NOT_FOUND_CATEGORY : LOAD_FAILED} />
      )}
      {list?.length === 0 && (
        <div className="flex flex-col gap-3">
          <Notice text={PAIRS_NONE} />
          <Link href={`/pronunciation/${categoryId}`} className={`${BUTTON} w-fit`}>
            {PAIRS_PRACTISE}
          </Link>
        </div>
      )}
      {list && round && (
        <>
          <p role="status" aria-label="Số câu đúng trong buổi này" className="text-sm font-medium">
            {pairsScore(round.right, round.answered)}
          </p>
          <TurnView
            key={`${round.turn.pair.id}-${round.turn.played}`}
            round={round}
            categoryId={categoryId}
            onChoose={(side) => setRound(choose(round, side))}
            onNext={() => setRound(nextTurn(round, list))}
          />
        </>
      )}
    </section>
  );
}
