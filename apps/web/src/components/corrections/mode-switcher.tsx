'use client';

import { SpellCheck } from 'lucide-react';
import { useState } from 'react';

import { ModePicker, useCorrectionMode } from '@/components/corrections/mode-picker';
import { modeName } from '@/lib/corrections/mode-copy';

/**
 * T020 (feature 012, FR-004, FR-005): the chat header button that always shows the mode in use and
 * opens the three modes to switch. The change is saved in the profile and read by the next turn.
 */
export function ModeSwitcher() {
  const mode = useCorrectionMode();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="correction-mode-panel"
        onClick={() => setOpen(!open)}
        className="flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium hover:bg-accent"
      >
        <SpellCheck className="size-4" aria-hidden />
        Sửa lỗi: {modeName(mode)}
      </button>
      {open && (
        <div
          id="correction-mode-panel"
          role="group"
          aria-label="Cách sửa lỗi của bạn AI"
          className="absolute right-0 z-10 mt-2 w-80 rounded-lg border bg-card p-3 shadow-md"
        >
          <ModePicker compact onSaved={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
