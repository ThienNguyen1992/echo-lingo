import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** What the parrot is doing: greeting, celebrating, hearing you, working something out, or resting. */
export type MascotMood = 'hello' | 'happy' | 'listening' | 'thinking' | 'sleeping';

const WING = 'M9 17c6 0 9 4 8 11-5 1-10-2-10-8 0-1.5.6-3 2-3Z';

/** The parrot of the logo as a character. Decoration only: the text next to it carries the meaning. */
export function Mascot({ mood, className }: { mood: MascotMood; className?: string }) {
  return (
    <svg
      aria-hidden
      data-mood={mood}
      viewBox="0 0 48 44"
      className={cn('shrink-0', mood === 'happy' && 'parrot-hop', className)}
    >
      <g transform={mood === 'listening' ? 'translate(4 8) rotate(-7 16 34)' : 'translate(4 8)'}>
        {mood === 'hello' && (
          <g transform="translate(-2 6) rotate(168 9 19)">
            <path className="mascot-wave" fill="#e07f00" d={WING} />
          </g>
        )}
        <path fill="#b45f00" d="M13 8C12 3.5 16 1 21 1.5c-1.8 1.2-2.3 2.8-2 5.5Z" />
        <path
          className="fill-primary"
          d="M16 6c7.5 0 12.5 5 12.5 12 0 9-6 16-15 16C7 34 4 28 4 20 4 11.5 9 6 16 6Z"
        />
        <circle cx="20" cy="15.5" r="5.8" fill="#fff3e0" />
        <Eye mood={mood} />
        <path
          fill="#b45f00"
          d="M26 11.5c5.5-.3 8.5 4 6.7 11.2-.3 1-1.3 1-1.7.1-1-2.3-2.7-3.5-5.3-4.3Z"
        />
        {mood !== 'hello' && <path fill="#e07f00" d={WING} />}
      </g>
      <Signs mood={mood} />
    </svg>
  );
}

function Eye({ mood }: { mood: MascotMood }) {
  if (mood === 'happy' || mood === 'sleeping') {
    return (
      <path
        d={mood === 'happy' ? 'M16.8 17q3.2-4.6 6.4 0' : 'M16.8 15q3.2 3.6 6.4 0'}
        fill="none"
        stroke="#191919"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    );
  }
  const [x, y] = mood === 'thinking' ? [21.8, 13.2] : [20.8, 15.5];
  return <circle className="mascot-blink" cx={x} cy={y} r="2.3" fill="#191919" />;
}

/** What floats around the head: Z Z when asleep, dots when thinking, sound waves when listening. */
function Signs({ mood }: { mood: MascotMood }) {
  const line = 'mascot-fade fill-none stroke-brand-ink';
  if (mood === 'thinking') {
    return (
      <g className="fill-brand-ink">
        <circle className="mascot-fade" cx="34" cy="14" r="1.4" />
        <circle className="mascot-fade" cx="38.5" cy="9.5" r="1.9" />
        <circle className="mascot-fade" cx="44" cy="4.5" r="2.5" />
      </g>
    );
  }
  if (mood === 'sleeping') {
    return (
      <g strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path className={line} d="M33 11h3.5l-3.5 4h3.5" />
        <path className={line} d="M39 3h5l-5 6h5" />
      </g>
    );
  }
  if (mood === 'listening') {
    return (
      <g strokeWidth="1.6" strokeLinecap="round">
        <path className={line} d="M39.5 14.5q2.5 4 0 8" />
        <path className={line} d="M43 12q4 6.5 0 13" />
      </g>
    );
  }
  return null;
}

/** A card with the parrot beside a message: an empty screen, a wait or a problem, and what to do next. */
export function MascotNote({
  mood,
  className,
  children,
  ...rest
}: { mood: MascotMood } & ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rise-in flex flex-col items-center gap-5 rounded-2xl border bg-card p-6 text-center sm:flex-row sm:text-left',
        className,
      )}
      {...rest}
    >
      <Mascot mood={mood} className="w-28" />
      <div className="flex min-w-0 flex-col items-center gap-3 sm:items-start">{children}</div>
    </div>
  );
}

/** A list that could not be loaded: what happened, and a way to ask again. */
export function LoadProblem({ onRetry, children }: { onRetry: () => void; children: ReactNode }) {
  return (
    <MascotNote mood="thinking">
      <p role="alert" className="text-sm text-destructive">
        {children}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-accent"
      >
        Thử lại
      </button>
    </MascotNote>
  );
}
