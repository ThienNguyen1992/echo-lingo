'use client';

import { useState } from 'react';

import { WordSpeaker } from '@/components/topics/word-speaker';
import { REPORT_COPY } from '@/lib/report/copy';
import { isCorrectAnswer, listeningScore } from '@/lib/report/exercise';
import type { ListeningItem } from '@/lib/report/report-api';
import { cn } from '@/lib/utils';

/**
 * Listening exercise (FR-013, research R4): the learner plays a sentence the partner said, picks an
 * answer and sees at once if it is right. The sentence is shown after the answer. Nothing is sent or
 * stored (clarification 1): a reload starts again.
 */
export function ReportListening({ items }: { items: readonly ListeningItem[] }) {
  const [answers, setAnswers] = useState<(number | undefined)[]>([]);
  if (items.length === 0) return null;
  const score = listeningScore(items, answers);
  return (
    <section aria-labelledby="report-listening-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="report-listening-title" className="text-lg font-semibold">
          {REPORT_COPY.listeningHeading}
        </h3>
        {score.answered > 0 && (
          <div className="flex items-center gap-3 text-sm">
            <span data-testid="listening-score">
              {REPORT_COPY.listeningScore}: {score.correct}/{score.total}
            </span>
            <button
              type="button"
              onClick={() => setAnswers([])}
              className="rounded-lg border px-3 py-1 text-xs hover:bg-accent"
            >
              {REPORT_COPY.listeningRedo}
            </button>
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{REPORT_COPY.listeningHint}</p>
      <ol className="flex flex-col gap-3">
        {items.map((item, index) => (
          <Question
            key={item.messageId}
            item={item}
            chosen={answers[index]}
            onChoose={(option) =>
              setAnswers((current) => {
                if (current[index] !== undefined) return current;
                const next = [...current];
                next[index] = option;
                return next;
              })
            }
          />
        ))}
      </ol>
    </section>
  );
}

function Question({
  item,
  chosen,
  onChoose,
}: {
  item: ListeningItem;
  chosen: number | undefined;
  onChoose: (option: number) => void;
}) {
  const answered = chosen !== undefined;
  return (
    <li data-testid="listening-item" className="rounded-xl border bg-card p-4 text-sm">
      <div className="flex items-center gap-2">
        <WordSpeaker word={item.sentence} label={REPORT_COPY.listenSentence} />
        <span className="font-medium">{REPORT_COPY.listenSentence}</span>
      </div>
      <p lang="en" className="mt-2 font-medium">
        {item.question}
      </p>
      <p lang="vi" className="mt-1 text-xs text-muted-foreground">
        {item.hintVi}
      </p>
      <div role="group" aria-label={item.question} className="mt-2 flex flex-col gap-1.5">
        {item.options.map((option, optionIndex) => (
          <OptionButton
            key={option}
            text={option}
            state={optionState(answered, optionIndex, chosen, item.correctIndex)}
            answered={answered}
            pressed={chosen === optionIndex}
            onClick={() => onChoose(optionIndex)}
          />
        ))}
      </div>
      {chosen !== undefined && <Answer item={item} chosen={chosen} />}
    </li>
  );
}

function OptionButton({
  text,
  state,
  answered,
  pressed,
  onClick,
}: {
  text: string;
  state: 'idle' | 'right' | 'wrong';
  answered: boolean;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      lang="en"
      disabled={answered}
      aria-pressed={pressed}
      onClick={onClick}
      data-state={state}
      className={cn(
        'rounded-lg border px-3 py-2 text-left disabled:cursor-default',
        !answered && 'hover:bg-accent',
        state === 'right' && 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950',
        state === 'wrong' && 'border-destructive bg-destructive/10',
      )}
    >
      {text}
    </button>
  );
}

/** Right or wrong at once, and the sentence the partner said (only now, so the exercise stays a listening one). */
function Answer({ item, chosen }: { item: ListeningItem; chosen: number }) {
  const right = isCorrectAnswer(item, chosen);
  return (
    <div role="status" data-testid="listening-answer" className="mt-3 flex flex-col gap-1">
      <p className={right ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'font-medium'}>
        {right
          ? REPORT_COPY.listeningCorrect
          : `${REPORT_COPY.listeningWrong} ${item.options[item.correctIndex]}`}
      </p>
      <p lang="en" className="text-muted-foreground">
        <span className="font-medium text-foreground">{REPORT_COPY.listeningSentenceLabel}: </span>
        {item.sentence}
      </p>
    </div>
  );
}

function optionState(
  answered: boolean,
  option: number,
  chosen: number | undefined,
  correct: number,
): 'idle' | 'right' | 'wrong' {
  if (!answered) return 'idle';
  if (option === correct) return 'right';
  return option === chosen ? 'wrong' : 'idle';
}
