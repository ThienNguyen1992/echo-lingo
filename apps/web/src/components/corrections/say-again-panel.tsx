'use client';

import { CUSTOM_SENTENCE_MAX_LENGTH } from '@echo-lingo/contracts';
import type { Correction, CustomAssessmentResult } from '@echo-lingo/contracts';
import { Mic } from 'lucide-react';
import { useState } from 'react';

import { RecordButton, RecordingProgress } from '@/components/pronunciation/record-controls';
import { SentenceWords } from '@/components/pronunciation/sentence-words';
import { BUTTON } from '@/components/pronunciation/styles';
import { sayAgainOutcome } from '@/lib/corrections/say-again-outcome';
import { useSayAgain } from '@/lib/corrections/use-say-again';
import type { PracticeWord, WordResult } from '@/lib/pronunciation/api';

/**
 * T056 (feature 012, FR-023 to FR-025): "Nói lại" on a card. The button only exists when the browser
 * can record and the sentence is short enough to be scored. The panel says the corrected sentence,
 * records it, and answers: confirmed with the score and the coloured words of Pronunciation Practice,
 * or "a different sentence" with no score and a chance to try again. Closing it leaves the card and
 * the saved mistake as they were.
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
  if (card.corrected.length > CUSTOM_SENTENCE_MAX_LENGTH) return null;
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
      className="mt-3 flex w-full flex-col gap-3 rounded-lg border bg-background p-3"
    >
      <p className="text-sm">
        {prompt}{' '}
        <span lang="en" className="font-semibold">
          {card.corrected}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <RecordButton attempt={attempt} againLabel="Thử lại" />
        <button type="button" className={BUTTON} onClick={onClose} disabled={attempt.scoring}>
          Đóng
        </button>
      </div>
      <RecordingProgress attempt={attempt}>
        {attempt.notice && (
          <p role="alert" data-testid="say-again-notice" className="text-sm">
            {attempt.notice}
          </p>
        )}
      </RecordingProgress>
      {attempt.result && <Answer result={attempt.result} />}
    </section>
  );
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
