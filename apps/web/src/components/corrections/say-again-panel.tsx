'use client';

import type { Correction, CustomAssessmentResult } from '@echo-lingo/contracts';
import { Loader2, Mic, Square } from 'lucide-react';
import { useState } from 'react';

import { RecordingIndicator } from '@/components/conversation/recording-indicator';
import { SentenceWords } from '@/components/pronunciation/sentence-words';
import { BUTTON } from '@/components/pronunciation/styles';
import { sayAgainOutcome } from '@/lib/corrections/say-again-outcome';
import { useSayAgain } from '@/lib/corrections/use-say-again';
import type { PracticeWord, WordResult } from '@/lib/pronunciation/api';
import { MAX_RECORD_SECONDS } from '@/lib/pronunciation/labels';
import { cn } from '@/lib/utils';

/**
 * T056 (feature 012, FR-023 to FR-025): "Nói lại" on a card. The button only exists when the browser
 * can record. The panel says the corrected sentence, records it, and answers: confirmed with the
 * score and the coloured words of Pronunciation Practice, or "a different sentence" with no score
 * and a chance to try again. Closing it leaves the card and the saved mistake as they were.
 */
export function SayAgain({
  card,
  prompt = 'Hãy nói câu đúng:',
}: {
  card: Pick<Correction, 'corrected'>;
  prompt?: string;
}) {
  const [open, setOpen] = useState(false);
  const attempt = useSayAgain(card.corrected);
  if (attempt.recorder.supported !== true) return null;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-accent"
      >
        <Mic className="size-3.5" aria-hidden />
        Nói lại
      </button>
    );
  }
  return <Panel card={card} prompt={prompt} attempt={attempt} onClose={() => setOpen(false)} />;
}

type Attempt = ReturnType<typeof useSayAgain>;

function Panel({
  card,
  prompt,
  attempt,
  onClose,
}: {
  card: Pick<Correction, 'corrected'>;
  prompt: string;
  attempt: Attempt;
  onClose: () => void;
}) {
  return (
    <section
      aria-label="Nói lại câu đúng"
      data-testid="say-again-panel"
      className="mt-3 flex flex-col gap-3 rounded-lg border bg-background p-3"
    >
      <p className="text-sm">
        {prompt}{' '}
        <span lang="en" className="font-semibold">
          {card.corrected}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <RecordButton attempt={attempt} />
        <button type="button" className={BUTTON} onClick={onClose} disabled={attempt.scoring}>
          Đóng
        </button>
      </div>
      <Status attempt={attempt} />
      {attempt.result && <Answer result={attempt.result} />}
    </section>
  );
}

function RecordButton({ attempt }: { attempt: Attempt }) {
  const { recorder, recording, scoring, toggle } = attempt;
  const waiting = recorder.status === 'requesting';
  const tried = attempt.result !== null || attempt.notice !== null;
  const label = recording ? 'Dừng và chấm điểm' : tried ? 'Thử lại' : 'Ghi âm';
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={scoring || waiting}
      aria-pressed={recording}
      className={cn(BUTTON, recording && 'border-destructive bg-destructive text-white')}
    >
      {recording ? (
        <Square className="size-4" aria-hidden />
      ) : (
        <Mic className="size-4" aria-hidden />
      )}
      {label}
    </button>
  );
}

function Status({ attempt }: { attempt: Attempt }) {
  const { recording, scoring, notice } = attempt;
  if (recording) {
    return (
      <RecordingIndicator
        level={attempt.recorder.level}
        seconds={attempt.recorder.seconds}
        limitSeconds={MAX_RECORD_SECONDS}
      />
    );
  }
  if (scoring) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Đang chấm điểm…
      </p>
    );
  }
  if (notice) {
    return (
      <p role="alert" data-testid="say-again-notice" className="text-sm">
        {notice}
      </p>
    );
  }
  return null;
}

/** The answer: confirmed with a score and coloured words, a different sentence, or no usable sound. */
function Answer({ result }: { result: CustomAssessmentResult }) {
  const outcome = sayAgainOutcome(result);
  if (outcome.kind !== 'confirmed') {
    return (
      <p role="status" data-testid="say-again-answer" data-kind={outcome.kind} className="text-sm">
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
    <div data-testid="say-again-answer" data-kind="confirmed" className="flex flex-col gap-2">
      <p role="status" className="text-sm font-medium">
        Đúng rồi, bạn đã nói đúng câu! Điểm phát âm: {outcome.overall}/100 ({outcome.label})
      </p>
      {outcome.note && <p className="text-xs text-muted-foreground">{outcome.note}</p>}
      <SentenceWords words={listed} results={words} selected={null} onSelect={() => undefined} />
    </div>
  );
}
