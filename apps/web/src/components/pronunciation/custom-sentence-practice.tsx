'use client';

import type { CustomAssessmentResult } from '@echo-lingo/contracts';
import { Mic, Square, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { RecordingIndicator } from '@/components/conversation/recording-indicator';
import { SentenceWords } from '@/components/pronunciation/sentence-words';
import { BUTTON } from '@/components/pronunciation/styles';
import { sayAgainOutcome } from '@/lib/corrections/say-again-outcome';
import { useSayAgain } from '@/lib/corrections/use-say-again';
import type { PracticeWord, WordResult } from '@/lib/pronunciation/api';
import { modelAudio } from '@/lib/pronunciation/api';
import { MAX_RECORD_SECONDS } from '@/lib/pronunciation/labels';
import { MAX_PRACTICE_TEXT_LENGTH } from '@/lib/report/pronunciation-link';
import { cn } from '@/lib/utils';

/**
 * Custom sentence practice panel shown on `/pronunciation?text=…` when opened from a report
 * mistake's "Luyện phát âm câu này" button (FB-24).
 */
export function CustomSentencePractice({ initialText }: { initialText: string }) {
  const [sentence, setSentence] = useState(initialText);
  const [open, setOpen] = useState(true);
  const attempt = useSayAgain(sentence.trim());
  const { playing, play } = useModelPlayback(sentence);

  useEffect(() => {
    setSentence(initialText);
    setOpen(true);
  }, [initialText]);

  if (!open) return null;

  return (
    <section
      aria-labelledby="custom-sentence-practice-title"
      data-testid="custom-sentence-practice"
      className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="custom-sentence-practice-title" className="text-lg font-semibold">
          Luyện phát âm câu này
        </h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded border px-2 py-1 text-xs hover:bg-accent"
        >
          Đóng
        </button>
      </div>
      <input
        type="text"
        lang="en"
        value={sentence}
        maxLength={MAX_PRACTICE_TEXT_LENGTH}
        onChange={(e) => setSentence(e.target.value)}
        aria-label="Câu cần luyện phát âm"
        data-testid="custom-practice-input"
        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
      />
      <PracticeControls
        playing={playing}
        onPlay={() => void play()}
        attempt={attempt}
        empty={!sentence.trim()}
      />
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
      {attempt.result && <CustomAnswer result={attempt.result} />}
    </section>
  );
}

function useModelPlayback(sentence: string) {
  const audioRef = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => stopAudio(audioRef), []);

  async function play() {
    const text = sentence.trim();
    if (!text) return;
    stopAudio(audioRef);
    setPlaying(true);
    const url = await modelAudio(text, 'normal');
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
  return { playing, play };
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
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={onPlay} disabled={playing || empty} className={BUTTON}>
        <Volume2 className="size-4" aria-hidden />
        Nghe mẫu
      </button>
      {attempt.recorder.supported === true && (
        <button
          type="button"
          onClick={attempt.toggle}
          disabled={attempt.scoring || attempt.recorder.status === 'requesting'}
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
          {attempt.recording ? 'Dừng và chấm điểm' : 'Ghi âm'}
        </button>
      )}
    </div>
  );
}

function CustomAnswer({ result }: { result: CustomAssessmentResult }) {
  const outcome = sayAgainOutcome(result);
  if (outcome.kind !== 'confirmed') {
    return (
      <p role="status" className="text-sm">
        {outcome.message}
      </p>
    );
  }
  const words = result.words as unknown as WordResult[];
  const listed: PracticeWord[] = words.map((word) => ({
    text: word.text,
    ipa: word.expected,
    focus: false,
  }));
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="text-sm font-medium">
        {`Điểm phát âm: ${outcome.overall}/100 (${outcome.label})`}
      </p>
      <SentenceWords words={listed} results={words} selected={null} onSelect={() => undefined} />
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
