'use client';

import type { Correction } from '@echo-lingo/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { EarlierMistake } from '@/components/corrections/earlier-mistake';
import { SayAgain } from '@/components/corrections/say-again-panel';
import { dismissMistake, sessionMistakesKey } from '@/lib/corrections/api';
import { cardLines, highlightWrong } from '@/lib/corrections/cards';
import { cn } from '@/lib/utils';

/**
 * T033 (feature 012, FR-010): one correction card with its four lines: what the learner said (the
 * wrong part marked), the corrected sentence, a more natural way to say it, and why in
 * Vietnamese. The English lines carry `lang="en"` so a screen reader pronounces them in English.
 * Plain text only, never HTML.
 *
 * With a `sessionId` the card also has "Đây không phải lỗi" (T043, FR-021): the card is greyed and
 * the mistake no longer counts as "the same kind again".
 */
export function CorrectionCard({ card, sessionId }: { card: Correction; sessionId?: string }) {
  const lines = cardLines(card);
  const [dismissed, setDismissed] = useState(card.dismissed);
  return (
    <aside
      aria-label="Gợi ý sửa lỗi"
      data-testid="correction-card"
      data-category={card.category}
      data-dismissed={dismissed}
      className={cn(
        'rise-in w-full max-w-[85%] rounded-xl border bg-card p-3 text-sm shadow-sm',
        dismissed && 'opacity-60',
      )}
    >
      <dl className="flex flex-col gap-2">
        {lines.map((line) => (
          <div key={line.key} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
            <dt className="shrink-0 font-medium text-muted-foreground sm:w-28">{line.label}</dt>
            <dd lang={line.lang} data-line={line.key} className="break-words">
              {line.key === 'said' ? <Said said={card.said} wrong={card.wrong} /> : line.text}
            </dd>
          </div>
        ))}
      </dl>
      <EarlierMistake earlier={card.earlier} />
      <div className="flex flex-wrap items-start gap-x-2">
        <SayAgain card={card} />
        {sessionId && (
          <DismissControl
            sessionId={sessionId}
            mistakeId={card.id}
            dismissed={dismissed}
            onDismissed={() => setDismissed(true)}
          />
        )}
      </div>
    </aside>
  );
}

/** "Đây không phải lỗi", or the note that it was marked; a failure keeps the card as it was. */
function DismissControl({
  sessionId,
  mistakeId,
  dismissed,
  onDismissed,
}: {
  sessionId: string;
  mistakeId: string;
  dismissed: boolean;
  onDismissed: () => void;
}) {
  const queryClient = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () => dismissMistake(sessionId, mistakeId),
    onSuccess: () => {
      onDismissed();
      void queryClient.invalidateQueries({ queryKey: sessionMistakesKey(sessionId) });
    },
  });
  if (dismissed) {
    return <p className="mt-2 text-xs text-muted-foreground">Đã đánh dấu: không phải lỗi.</p>;
  }
  return (
    <div className="mt-2 flex items-center gap-3">
      <button
        type="button"
        onClick={() => dismiss.mutate()}
        disabled={dismiss.isPending}
        className="rounded border px-2 py-1 text-xs hover:bg-accent disabled:opacity-50"
      >
        Đây không phải lỗi
      </button>
      {dismiss.isError && (
        <span role="alert" className="text-xs text-destructive">
          Chưa lưu được, bạn thử lại nhé.
        </span>
      )}
    </div>
  );
}

/** The learner's sentence with the wrong part marked (also by a line under it, not by colour alone). */
function Said({ said, wrong }: { said: string; wrong: string }) {
  const [before, mistake, after] = highlightWrong(said, wrong);
  return (
    <>
      {before}
      {mistake && (
        <mark
          className="rounded bg-destructive/15 px-0.5 text-foreground underline decoration-destructive decoration-wavy underline-offset-2"
          data-testid="wrong-part"
        >
          {mistake}
        </mark>
      )}
      {after}
    </>
  );
}
