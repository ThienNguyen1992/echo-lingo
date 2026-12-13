'use client';

import { Volume2, VolumeX } from 'lucide-react';

import { cn } from '@/lib/utils';

/** T053: turns the partner's voice on or off for this device; the text is always shown. */
export function VoiceSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const Icon = on ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Giọng nói của bạn AI"
      title={on ? 'Tắt giọng nói của bạn AI' : 'Bật giọng nói của bạn AI'}
      onClick={() => onChange(!on)}
      className={cn(
        'flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium hover:bg-accent',
        !on && 'text-muted-foreground',
      )}
    >
      <Icon className="size-4" aria-hidden />
      {on ? 'Giọng AI: bật' : 'Giọng AI: tắt'}
    </button>
  );
}
