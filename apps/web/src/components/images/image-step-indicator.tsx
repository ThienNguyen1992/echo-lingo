import type { ImageStep } from '@echo-lingo/contracts';
import { Check } from 'lucide-react';

import { markOf, STEP_COPY, STEP_LABELS } from '@/lib/images/steps';
import { cn } from '@/lib/utils';

/**
 * T052 (feature 007, US2, FR-017): the three steps of an Image talk and the closing, with the one the talk is
 * in marked. It reads the step the server saved (the partner and the indicator agree by construction).
 */
export function ImageStepIndicator({ current }: { current: ImageStep }) {
  return (
    <ol aria-label={STEP_COPY.indicator} className="flex flex-wrap items-center gap-1.5 text-xs">
      {STEP_LABELS.map(({ step, label }) => {
        const mark = markOf(step, current);
        return (
          <li
            key={step}
            data-step={step}
            data-mark={mark}
            aria-current={mark === 'current' ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1 rounded-full border px-2.5 py-1',
              mark === 'current' && 'border-primary bg-primary text-primary-foreground',
              mark === 'done' && 'text-muted-foreground',
              mark === 'todo' && 'text-muted-foreground/70',
            )}
          >
            {mark === 'done' ? (
              <Check className="size-3" aria-hidden />
            ) : (
              <span aria-hidden>{step <= 3 ? step : '·'}</span>
            )}
            <span data-testid="step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
