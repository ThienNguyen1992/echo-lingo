import type { SessionPlan } from '@echo-lingo/contracts';
import { Check, SkipForward } from 'lucide-react';

import { currentStepText, SKIPPED_NOTE, STAGE_BAR_LABEL, stageSteps } from '@/lib/mc/stage-copy';
import { cn } from '@/lib/utils';

/**
 * Feature 009 (US1): the five steps of the session in order, the current one marked, the finished ones
 * ticked and a skipped warm-up named as skipped. It only shows the plan; it changes nothing.
 */
export function StageBar({ plan }: { plan: SessionPlan }) {
  return (
    <nav aria-label={STAGE_BAR_LABEL}>
      <p className="sr-only" role="status">
        {currentStepText(plan)}
      </p>
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs">
        {stageSteps(plan).map(({ stage, label, state }, index) => (
          <li
            key={stage}
            data-stage={stage}
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1 rounded-full border px-2 py-0.5 transition-colors duration-500',
              state === 'current' && 'border-primary bg-primary text-primary-foreground',
              state === 'done' && 'border-emerald-600 text-emerald-700 dark:text-emerald-400',
              state === 'upcoming' && 'text-muted-foreground opacity-70',
              state === 'skipped' && 'text-muted-foreground line-through',
            )}
          >
            <span aria-hidden>
              {state === 'done' ? <Check className="pop-in size-3" /> : index + 1}
            </span>
            {/* On a phone only the current step shows its name, so the row leaves room for the chat. */}
            <span className={cn(state !== 'current' && 'max-sm:sr-only')}>{label}</span>
            {state === 'skipped' && (
              <span className="flex items-center gap-0.5 no-underline">
                <SkipForward className="size-3" aria-hidden />
                <span className="sr-only">{SKIPPED_NOTE}</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
