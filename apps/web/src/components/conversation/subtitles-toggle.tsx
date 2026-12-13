'use client';

import { Captions, CaptionsOff } from 'lucide-react';

import { cn } from '@/lib/utils';

/** T081 (FR-022): shows or hides the text of the partner's replies on this device; own messages stay. */
export function SubtitlesToggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const Icon = on ? Captions : CaptionsOff;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Phụ đề lời của bạn AI"
      title={on ? 'Ẩn chữ trong lời của bạn AI' : 'Hiện chữ trong lời của bạn AI'}
      onClick={() => onChange(!on)}
      className={cn(
        'flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium hover:bg-accent',
        !on && 'text-muted-foreground',
      )}
    >
      <Icon className="size-4" aria-hidden />
      {on ? 'Phụ đề: bật' : 'Phụ đề: tắt'}
    </button>
  );
}
