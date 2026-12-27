import { Check, Minus, TriangleAlert } from 'lucide-react';

import { SOUND_LEGEND, SOUND_LEVELS, SOUND_MAP_NOTE } from '@/lib/pronunciation/labels';
import type { SoundLevel } from '@/lib/pronunciation/sound-stats';
import { cn } from '@/lib/utils';

/** A level is told by its icon, its words and its border, never by colour alone. */
export const LEVEL_STYLE: Record<SoundLevel, string> = {
  unknown: 'border-dashed bg-card',
  practise: 'border-2 border-red-600 bg-red-50 dark:bg-red-950',
  fair: 'border-2 border-amber-500 bg-amber-50 dark:bg-amber-950',
  good: 'border-2 border-emerald-600 bg-emerald-50 dark:bg-emerald-950',
};

const ICON = { practise: TriangleAlert, fair: Minus, good: Check } as const;

export function LevelMark({ level }: { level: SoundLevel }) {
  if (level === 'unknown') return null;
  const Icon = ICON[level];
  return (
    <span className="flex items-center gap-1 text-[0.7rem] font-semibold">
      <Icon className="size-3" aria-hidden />
      {SOUND_LEVELS[level]}
    </span>
  );
}

export function SoundLegend() {
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label={SOUND_LEGEND} className="flex flex-wrap gap-2 text-xs">
        {(['practise', 'fair', 'good', 'unknown'] as const).map((level) => (
          <li key={level} className={cn('rounded-lg border px-2 py-1', LEVEL_STYLE[level])}>
            {level === 'unknown' ? SOUND_LEVELS.unknown : <LevelMark level={level} />}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{SOUND_MAP_NOTE}</p>
    </div>
  );
}
