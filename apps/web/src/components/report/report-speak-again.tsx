'use client';

import { useState } from 'react';

import { SayAgain } from '@/components/corrections/say-again-panel';
import { REPORT_COPY } from '@/lib/report/copy';
import { targetsUsed } from '@/lib/report/exercise';
import type { SpeakAgain } from '@/lib/report/report-api';
import { cn } from '@/lib/utils';

/**
 * Speak-again exercise (FR-014, research R5): a new situation that needs the words and structures
 * just corrected. The learner says each phrase through the existing "say again" scoring of the
 * pronunciation feature, or types an answer that is only checked for the target phrases here. Nothing
 * is stored.
 */
export function ReportSpeakAgain({ exercise }: { exercise: SpeakAgain }) {
  return (
    <section
      aria-labelledby="report-speak-again-title"
      data-testid="report-speak-again"
      className="flex flex-col gap-3"
    >
      <h3 id="report-speak-again-title" className="text-lg font-semibold">
        {REPORT_COPY.speakAgainHeading}
      </h3>
      <div className="rounded-xl border bg-card p-4 text-sm">
        <p lang="en" className="font-medium">
          {exercise.situation}
        </p>
        <p lang="vi" className="mt-1 text-muted-foreground">
          {exercise.hintVi}
        </p>
        <p className="mt-3 font-medium">{REPORT_COPY.speakAgainTargets}</p>
        <ul data-testid="speak-again-targets" className="mt-1 flex flex-col gap-2">
          {exercise.targetPhrases.map((phrase) => (
            <li key={phrase} className="flex flex-col gap-1">
              <span lang="en" className="break-words">
                {phrase}
              </span>
              <SayAgain card={{ corrected: phrase }} prompt={`${REPORT_COPY.speakAgainVoice}:`} />
            </li>
          ))}
        </ul>
        <TypedAnswer targets={exercise.targetPhrases} />
        <p className="mt-3 text-xs text-muted-foreground">{REPORT_COPY.speakAgainNotStored}</p>
      </div>
    </section>
  );
}

/** A typed answer, checked only for the target phrases; it never leaves the page. */
function TypedAnswer({ targets }: { targets: readonly string[] }) {
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState<string | null>(null);
  const uses = checked === null ? [] : targetsUsed(checked, targets);
  return (
    <>
      <label htmlFor="speak-again-text" className="mt-4 block font-medium">
        {REPORT_COPY.speakAgainType}
      </label>
      <textarea
        id="speak-again-text"
        data-testid="speak-again-input"
        lang="en"
        rows={3}
        maxLength={600}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setChecked(null);
        }}
        className="mt-1 w-full rounded-lg border bg-background p-2"
      />
      <button
        type="button"
        disabled={typed.trim().length === 0}
        onClick={() => setChecked(typed)}
        className="mt-2 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
      >
        {REPORT_COPY.speakAgainCheck}
      </button>
      {checked !== null && (
        <ul data-testid="speak-again-result" className="mt-2 flex flex-col gap-1">
          {uses.map((use) => (
            <li
              key={use.phrase}
              data-used={use.used}
              className={cn(
                use.used ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground',
              )}
            >
              {use.used ? REPORT_COPY.speakAgainUsed : REPORT_COPY.speakAgainMissing}:{' '}
              <span lang="en">{use.phrase}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
