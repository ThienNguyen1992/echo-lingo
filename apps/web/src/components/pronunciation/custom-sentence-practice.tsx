'use client';

import type { CustomAssessmentResult } from '@echo-lingo/contracts';
import { Mic, Square, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { RecordingIndicator } from '@/components/conversation/recording-indicator';
import { HintsPanel } from '@/components/pronunciation/hints-panel';
import { MisheardCard } from '@/components/pronunciation/misheard-card';
import { SentenceWords } from '@/components/pronunciation/sentence-words';
import { BUTTON } from '@/components/pronunciation/styles';
import { WordPopover } from '@/components/pronunciation/word-popover';
import { sayAgainOutcome } from '@/lib/corrections/say-again-outcome';
import { useSayAgain } from '@/lib/corrections/use-say-again';
import type { PracticeCategory, PracticeWord } from '@/lib/pronunciation/api';
import { modelAudio } from '@/lib/pronunciation/api';
import {
  CUSTOM_DIFFERENT_SENTENCE,
  CUSTOM_LISTEN_MODEL,
  CUSTOM_PRACTICE_LABEL,
  CUSTOM_PRACTICE_PLACEHOLDER,
  CUSTOM_PRACTICE_TITLE,
  CUSTOM_RECORD,
  CUSTOM_STOP_AND_SCORE,
  customScoreLine,
  MAX_RECORD_SECONDS,
} from '@/lib/pronunciation/labels';
import { MAX_PRACTICE_TEXT_LENGTH } from '@/lib/report/pronunciation-link';
import { cn } from '@/lib/utils';

/**
 * Custom sentence practice panel always shown at the top of `/pronunciation` (and pre-filled on
 * `/pronunciation?text=…` when opened from a report mistake or review card).
 */
export function CustomSentencePractice({
  initialText,
  categories = [],
}: {
  initialText: string;
  categories?: PracticeCategory[];
}) {
  const [sentence, setSentence] = useState(initialText);
  const trimmed = sentence.trim();
  const attempt = useSayAgain(trimmed);
  const { playing, play, stop } = useModelPlayback(sentence);

  useEffect(() => setSentence(initialText), [initialText]);

  function handleChange(next: string) {
    if (next.trim() !== trimmed) {
      stop();
      attempt.reset();
    }
    setSentence(next);
  }

  return (
    <section
      aria-labelledby="custom-sentence-practice-title"
      data-testid="custom-sentence-practice"
      className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <h2 id="custom-sentence-practice-title" className="text-lg font-semibold">
        {CUSTOM_PRACTICE_TITLE}
      </h2>
      <input
        type="text"
        lang="en"
        value={sentence}
        // What is being said must stay what will be scored.
        readOnly={attempt.recording || attempt.recorder.status === 'requesting'}
        placeholder={CUSTOM_PRACTICE_PLACEHOLDER}
        maxLength={MAX_PRACTICE_TEXT_LENGTH}
        onChange={(e) => handleChange(e.target.value)}
        aria-label={CUSTOM_PRACTICE_LABEL}
        data-testid="custom-practice-input"
        className="w-full rounded-lg border bg-background px-3 py-2 text-sm read-only:opacity-60"
      />
      <PracticeControls
        playing={playing}
        onPlay={() => void play()}
        attempt={attempt}
        empty={!trimmed}
      />
      <CustomStatus attempt={attempt} categories={categories} />
    </section>
  );
}

function CustomStatus({
  attempt,
  categories,
}: {
  attempt: ReturnType<typeof useSayAgain>;
  categories: PracticeCategory[];
}) {
  return (
    <>
      {attempt.recording && (
        <RecordingIndicator
          level={attempt.recorder.level}
          seconds={attempt.recorder.seconds}
          limitSeconds={MAX_RECORD_SECONDS}
        />
      )}
      {attempt.notice && (
        <p role="alert" className="text-sm text-destructive">
          {attempt.notice}
        </p>
      )}
      {attempt.result && <CustomAnswer result={attempt.result} categories={categories} />}
    </>
  );
}

function useModelPlayback(sentence: string) {
  const audioRef = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  /** Changes on every stop, so a model reading that arrives late is dropped. */
  const request = useRef(0);

  function stop() {
    request.current += 1;
    stopAudio(audioRef);
    setPlaying(false);
  }
  useEffect(
    () => () => {
      request.current += 1;
      stopAudio(audioRef);
    },
    [],
  );

  async function play() {
    const text = sentence.trim();
    if (!text) return;
    stop();
    setPlaying(true);
    const mine = request.current;
    const url = await modelAudio(text, 'normal');
    if (mine !== request.current) {
      if (url) URL.revokeObjectURL(url);
      return;
    }
    if (!url) return setPlaying(false);
    const audio = new Audio(url);
    audioRef.current = { audio, url };
    audio.onended = () => setPlaying(false);
    try {
      await audio.play();
    } catch {
      setPlaying(false);
    }
  }
  return { playing, play, stop };
}

function PracticeControls({
  playing,
  onPlay,
  attempt,
  empty,
}: {
  playing: boolean;
  onPlay: () => void;
  attempt: ReturnType<typeof useSayAgain>;
  empty: boolean;
}) {
  const disabledRecord =
    (!attempt.recording && empty) || attempt.scoring || attempt.recorder.status === 'requesting';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={onPlay} disabled={playing || empty} className={BUTTON}>
        <Volume2 className="size-4" aria-hidden />
        {CUSTOM_LISTEN_MODEL}
      </button>
      {attempt.recorder.supported === true && (
        <button
          type="button"
          onClick={attempt.toggle}
          disabled={disabledRecord}
          aria-pressed={attempt.recording}
          className={cn(
            BUTTON,
            attempt.recording && 'border-destructive bg-destructive text-white',
          )}
        >
          {attempt.recording ? (
            <Square className="size-4" aria-hidden />
          ) : (
            <Mic className="size-4" aria-hidden />
          )}
          {attempt.recording ? CUSTOM_STOP_AND_SCORE : CUSTOM_RECORD}
        </button>
      )}
    </div>
  );
}

function CustomAnswer({
  result,
  categories,
}: {
  result: CustomAssessmentResult;
  categories: PracticeCategory[];
}) {
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => setSelected(null), [result]);

  const outcome = sayAgainOutcome(result);
  if (outcome.kind !== 'confirmed') {
    const message = outcome.kind === 'different' ? CUSTOM_DIFFERENT_SENTENCE : outcome.message;
    return (
      <p role="status" className="text-sm">
        {message}
      </p>
    );
  }
  const { words } = result;
  const listed: PracticeWord[] = words.map((word) => ({
    text: word.text,
    ipa: word.expected,
    focus: false,
  }));
  const picked = selected === null ? undefined : words[selected];
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-sm font-medium">
        {customScoreLine(outcome.overall, outcome.label)}
      </p>
      {outcome.note && <p className="text-xs text-muted-foreground">{outcome.note}</p>}
      <MisheardCard items={result.misheard} />
      <SentenceWords words={listed} results={words} selected={selected} onSelect={setSelected} />
      {picked && <WordPopover key={picked.index} word={picked} onClose={() => setSelected(null)} />}
      <HintsPanel result={result} categories={categories} words={words.map((word) => word.text)} />
    </div>
  );
}

function stopAudio(ref: { current: { audio: HTMLAudioElement; url: string } | null }) {
  const current = ref.current;
  if (!current) return;
  current.audio.pause();
  URL.revokeObjectURL(current.url);
  ref.current = null;
}
