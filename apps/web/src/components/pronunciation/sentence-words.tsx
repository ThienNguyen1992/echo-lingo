'use client';

import { Check, Ellipsis, Minus, X } from 'lucide-react';
import type { ReactNode } from 'react';

import type { PracticeWord, WordResult } from '@/lib/pronunciation/api';
import { RATING_INFO, wordAriaLabel } from '@/lib/pronunciation/labels';
import type { RatingIcon } from '@/lib/pronunciation/labels';
import { cn } from '@/lib/utils';

const ICONS: Record<RatingIcon, ReactNode> = {
  check: <Check className="size-3.5" aria-hidden />,
  minus: <Minus className="size-3.5" aria-hidden />,
  x: <X className="size-3.5" aria-hidden />,
  ellipsis: <Ellipsis className="size-3.5" aria-hidden />,
};

interface SentenceWordsProps {
  words: PracticeWord[];
  /** The scored words, in sentence order; none before the first attempt. */
  results?: WordResult[];
  selected: number | null;
  onSelect(index: number): void;
}

/**
 * T033 (FR-004, FR-020): the sentence word by word with its sounds. Before a score the words are
 * plain; after it each word is a button coloured by its rating, with an icon and a border style so
 * colour is never the only signal, and an `aria-label` that says the word, rating and score.
 */
export function SentenceWords({ words, results, selected, onSelect }: SentenceWordsProps) {
  return (
    <ul aria-label="Các từ trong câu" className="flex flex-wrap gap-2">
      {words.map((word, index) => {
        const result = results?.[index];
        return (
          <li key={`${index}-${word.text}`}>
            {result ? (
              <button
                type="button"
                onClick={() => onSelect(index)}
                aria-pressed={selected === index}
                aria-label={wordAriaLabel(result.text, result.rating, result.score)}
                data-rating={result.rating}
                className={cn(
                  'flex min-w-14 flex-col items-center gap-0.5 rounded-lg border px-3 py-1.5 text-center outline-offset-2',
                  RATING_INFO[result.rating].chip,
                  selected === index && 'ring-2 ring-foreground',
                )}
              >
                <span className="flex items-center gap-1 text-base font-semibold">
                  {ICONS[RATING_INFO[result.rating].icon]}
                  {word.text}
                </span>
                <span className="text-xs opacity-80">/{word.ipa}/</span>
              </button>
            ) : (
              <div className="flex min-w-14 flex-col items-center gap-0.5 rounded-lg border bg-card px-3 py-1.5 text-center">
                <span className="text-base font-semibold">{word.text}</span>
                <span className="text-xs text-muted-foreground">/{word.ipa}/</span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
