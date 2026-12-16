import type { Correction } from '@echo-lingo/contracts';

import { cardLines, highlightWrong } from '@/lib/corrections/cards';

/**
 * T033 (feature 012, FR-010): one correction card with its four lines: what the learner said (the
 * wrong part marked), the corrected sentence, a more natural way to say it, and why in
 * Vietnamese. The English lines carry `lang="en"` so a screen reader pronounces them in English.
 * Plain text only, never HTML.
 */
export function CorrectionCard({ card }: { card: Correction }) {
  const lines = cardLines(card);
  return (
    <aside
      aria-label="Gợi ý sửa lỗi"
      data-testid="correction-card"
      data-category={card.category}
      className="w-full max-w-[85%] rounded-xl border bg-card p-3 text-sm shadow-sm"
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
    </aside>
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
