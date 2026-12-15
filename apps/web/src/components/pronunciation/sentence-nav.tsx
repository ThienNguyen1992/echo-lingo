'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { BUTTON } from '@/components/pronunciation/styles';
import { NEXT_SENTENCE, PICKER_LABEL, PREVIOUS_SENTENCE } from '@/lib/pronunciation/labels';
import { cn } from '@/lib/utils';

interface SentenceNavProps {
  count: number;
  index: number;
  onGo(index: number): void;
}

/** T067: previous / next sentence and a picker of numbered sentences for the whole group. */
export function SentenceNav({ count, index, onGo }: SentenceNavProps) {
  if (count < 2) return null;
  return (
    <nav aria-label={PICKER_LABEL} className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={BUTTON}
        disabled={index === 0}
        onClick={() => onGo(index - 1)}
      >
        <ChevronLeft className="size-4" aria-hidden />
        {PREVIOUS_SENTENCE}
      </button>
      <ol className="flex flex-wrap gap-1">
        {Array.from({ length: count }, (_, position) => (
          <li key={position}>
            <button
              type="button"
              aria-label={`Câu ${position + 1}`}
              aria-current={position === index ? 'step' : undefined}
              onClick={() => onGo(position)}
              className={cn(
                'size-9 rounded-lg border text-sm font-medium hover:bg-accent',
                position === index && 'border-primary bg-primary text-primary-foreground',
              )}
            >
              {position + 1}
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={BUTTON}
        disabled={index === count - 1}
        onClick={() => onGo(index + 1)}
      >
        {NEXT_SENTENCE}
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </nav>
  );
}
