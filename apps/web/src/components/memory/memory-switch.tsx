'use client';

import { useId, useState } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';
import { updateMemoryEnabled } from '@/lib/memory/api';
import { MEMORY_COPY as COPY } from '@/lib/memory/copy';

/** T024 (feature 016, FR-015): memory on or off, saved at once. */
export function MemorySwitch() {
  const on = useAuth().user?.profile.memoryEnabled ?? false;
  const hint = useId();
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'saveFailed'>('idle');

  async function toggle() {
    setSaving('saving');
    try {
      await updateMemoryEnabled(!on);
      setSaving('saved');
    } catch {
      setSaving('saveFailed');
    }
  }

  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
      <label className="flex items-center gap-3 font-medium">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          // Not `disabled`, which would take the keyboard focus away.
          aria-disabled={saving === 'saving'}
          onChange={() => {
            if (saving !== 'saving') void toggle();
          }}
          aria-describedby={hint}
          className="size-4"
        />
        {COPY.switchLabel}
      </label>
      <p id={hint} className="text-sm text-muted-foreground">
        {COPY.switchHint}
      </p>
      <p
        role="status"
        className={`min-h-4 text-xs ${saving === 'saveFailed' ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        {saving !== 'idle' && COPY[saving]}
      </p>
    </div>
  );
}
