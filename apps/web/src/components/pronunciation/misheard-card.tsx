import { Ear } from 'lucide-react';

import { ListenWord } from '@/components/pronunciation/word-popover';
import type { AssessmentResult } from '@/lib/pronunciation/api';
import {
  listenToWord,
  MISHEARD_SAID,
  MISHEARD_SOUNDS,
  MISHEARD_TITLE,
} from '@/lib/pronunciation/labels';

/** A word of the pair with its Vietnamese meaning, when the word list has one. */
function Meant({ word, meaning }: { word: string; meaning: string | null }) {
  return (
    <>
      <strong lang="en" className="text-base">
        {word}
      </strong>
      {meaning && ` (${meaning})`}
    </>
  );
}

/**
 * What the mistake would do in a conversation: the word a listener might take each word for. Always
 * "might": the sounds come from a machine that can mishear.
 */
export function MisheardCard({ items }: { items: AssessmentResult['misheard'] }) {
  if (!items?.length) return null;
  return (
    <section
      aria-label={MISHEARD_TITLE}
      className="flex flex-col gap-3 rounded-xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-950 motion-safe:transition motion-safe:duration-500 motion-safe:starting:translate-y-2 motion-safe:starting:opacity-0 dark:bg-amber-950 dark:text-amber-50"
    >
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Ear className="size-5 shrink-0" aria-hidden />
        {MISHEARD_TITLE}
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.wordIndex} className="flex flex-col gap-2">
            <p className="text-sm">
              {MISHEARD_SAID} <Meant word={item.said} meaning={item.saidVi} /> → {MISHEARD_SOUNDS}{' '}
              <Meant word={item.heardAs} meaning={item.heardAsVi} />
            </p>
            <div className="flex flex-wrap gap-2 text-foreground">
              <ListenWord text={item.said} label={listenToWord(item.said)} />
              <ListenWord text={item.heardAs} label={listenToWord(item.heardAs)} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
