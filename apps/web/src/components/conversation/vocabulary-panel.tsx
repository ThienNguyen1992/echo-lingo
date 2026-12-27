'use client';

import type { TopicSnapshot } from '@echo-lingo/contracts';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

/**
 * T046 (FR-011, FR-013, FR-014): "Mục tiêu & từ vựng" panel during a topic conversation.
 * Goals are guidance only (never ticked); target words tick automatically as the learner uses
 * them; closed until opened, so the chat has the whole width; read-only once the conversation has
 * ended.
 */
export function VocabularyPanel({
  topic,
  usedWords,
  ended,
}: {
  topic: TopicSnapshot;
  usedWords: readonly string[];
  ended: boolean;
}) {
  const [open, setOpen] = useState(false);
  const usedSet = new Set(usedWords);
  const total = topic.targetWords.length;
  const usedCount = topic.targetWords.filter((w) => usedSet.has(w.text)).length;
  const allUsed = total > 0 && usedCount === total;

  return (
    <aside
      aria-label="Mục tiêu & từ vựng"
      data-readonly={ended ? 'true' : 'false'}
      className="flex max-h-[40dvh] shrink-0 flex-col gap-3 overflow-y-auto rounded-lg border bg-card px-4 py-2.5 text-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls="vocabulary-panel-body"
          className="flex flex-1 items-center justify-between gap-2 text-left font-semibold"
        >
          <span>Mục tiêu &amp; từ vựng</span>
          <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
            <span>
              {usedCount}/{total} từ mục tiêu
            </span>
            {open ? (
              <ChevronUp className="size-4" aria-hidden />
            ) : (
              <ChevronDown className="size-4" aria-hidden />
            )}
          </span>
        </button>
      </div>

      {ended && (
        <p className="text-xs text-muted-foreground">Chỉ xem · Cuộc trò chuyện đã kết thúc</p>
      )}

      <div
        id="vocabulary-panel-body"
        className={cn('flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-8', !open && 'hidden')}
      >
        {allUsed && (
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            Tuyệt vời! Bạn đã dùng hết tất cả từ mục tiêu.
          </p>
        )}
        <GoalList goals={topic.scenario.goals} />
        <section aria-labelledby="panel-words-heading" className="flex flex-col gap-1.5">
          <h2
            id="panel-words-heading"
            className="text-xs font-medium uppercase text-muted-foreground"
          >
            Từ mục tiêu
          </h2>
          <TargetWordList words={topic.targetWords} usedSet={usedSet} />
        </section>
      </div>
    </aside>
  );
}

function GoalList({ goals }: { goals: readonly string[] }) {
  return (
    <section aria-labelledby="panel-goals-heading" className="flex flex-col gap-1.5">
      <h2 id="panel-goals-heading" className="text-xs font-medium uppercase text-muted-foreground">
        Mục tiêu
      </h2>
      <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
        {goals.map((goal) => (
          <li key={goal}>{goal}</li>
        ))}
      </ul>
    </section>
  );
}

function TargetWordList({
  words,
  usedSet,
}: {
  words: TopicSnapshot['targetWords'];
  usedSet: ReadonlySet<string>;
}) {
  return (
    <ul aria-label="Từ mục tiêu" className="flex flex-wrap gap-1.5">
      {words.map((word) => {
        const used = usedSet.has(word.text);
        return (
          <li
            key={word.text}
            data-testid={`vocab-word-${word.text}`}
            data-used={used ? 'true' : 'false'}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs',
              used
                ? 'border-emerald-500/50 bg-emerald-500/10 font-medium text-emerald-700 dark:text-emerald-300'
                : 'text-foreground',
            )}
          >
            {used && <Check className="size-3.5 shrink-0" aria-hidden />}
            <span>{word.text}</span>
            <span className="sr-only">{used ? ' (đã dùng)' : ' (chưa dùng)'}</span>
          </li>
        );
      })}
    </ul>
  );
}
