'use client';

import { Loader2, Turtle, Volume2 } from 'lucide-react';

import { BUTTON } from '@/components/pronunciation/styles';
import { MODEL_UNAVAILABLE } from '@/lib/pronunciation/labels';
import type { ModelSpeed, ModelState } from '@/lib/pronunciation/use-model-audio';

interface ListenButtonsProps {
  state: ModelState;
  speed: ModelSpeed | null;
  onPlay(speed: ModelSpeed): void;
}

const CHOICES: { speed: ModelSpeed; label: string; Icon: typeof Volume2 }[] = [
  { speed: 'normal', label: 'Nghe mẫu', Icon: Volume2 },
  { speed: 'slow', label: 'Nghe chậm', Icon: Turtle },
];

/** The model reading at normal and at slow speed (FR-001). */
export function ListenButtons({ state, speed, onPlay }: ListenButtonsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {CHOICES.map(({ speed: choice, label, Icon }) => (
        <button
          key={choice}
          type="button"
          className={BUTTON}
          onClick={() => onPlay(choice)}
          disabled={state === 'loading'}
        >
          {state === 'loading' && speed === choice ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Icon className="size-4" aria-hidden />
          )}
          {label}
        </button>
      ))}
      {state === 'failed' && (
        <p role="status" className="text-sm text-muted-foreground">
          {MODEL_UNAVAILABLE}
        </p>
      )}
    </div>
  );
}
