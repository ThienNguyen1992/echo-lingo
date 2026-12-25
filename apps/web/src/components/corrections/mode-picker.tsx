'use client';

import type { CorrectionMode } from '@echo-lingo/contracts';
import { useId, useState } from 'react';

import { card } from '@/components/onboarding/choices';
import { useAuth } from '@/lib/auth/auth-provider';
import { updateCorrectionMode } from '@/lib/corrections/api';
import { MODE_COPY, MODE_ORDER, MODE_SAVE_ERROR, DEFAULT_MODE } from '@/lib/corrections/mode-copy';

/** The mode of the signed-in learner (Balanced until the profile says otherwise). */
export function useCorrectionMode(): CorrectionMode {
  const { user } = useAuth();
  return user?.profile.correctionMode ?? DEFAULT_MODE;
}

type Saving = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * T019 (feature 012, FR-001, FR-002): the three correction modes as radio cards, each with its
 * name and what it does. A choice is saved at once in the profile; the options are disabled while
 * it is being saved so a second click cannot overtake the first. `compact` is the small form for
 * the conversation header.
 */
export function ModePicker({
  compact = false,
  onSaved,
}: {
  compact?: boolean;
  onSaved?: (mode: CorrectionMode) => void;
}) {
  const current = useCorrectionMode();
  const group = useId();
  const [saving, setSaving] = useState<Saving>('idle');
  // The card chosen while it is being saved, so the choice shows at once and goes back if it fails.
  const [pending, setPending] = useState<CorrectionMode | null>(null);
  const shown = pending ?? current;

  async function choose(mode: CorrectionMode) {
    if (mode === current || saving === 'saving') return;
    setSaving('saving');
    setPending(mode);
    try {
      await updateCorrectionMode(mode);
      setSaving('saved');
      onSaved?.(mode);
    } catch {
      setSaving('failed');
    } finally {
      setPending(null);
    }
  }

  return (
    <fieldset className="flex flex-col gap-2" disabled={saving === 'saving'}>
      <legend className="mb-2 font-medium">Cách sửa lỗi</legend>
      <div className={compact ? 'flex flex-col gap-2' : 'grid gap-3 md:grid-cols-3'}>
        {MODE_ORDER.map((mode) => (
          <label
            key={mode}
            className={`${card} ${compact ? 'p-2 text-sm' : ''} ${saving === 'saving' ? 'opacity-60' : ''}`}
          >
            <input
              type="radio"
              name={`correction-mode-${group}`}
              value={mode}
              checked={shown === mode}
              onChange={() => void choose(mode)}
              aria-label={MODE_COPY[mode].name}
              aria-describedby={`${group}-${mode}`}
              className="mt-1"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium">{MODE_COPY[mode].name}</span>
              <span id={`${group}-${mode}`} className="text-sm text-muted-foreground">
                {MODE_COPY[mode].description}
              </span>
            </span>
          </label>
        ))}
      </div>
      <p role="status" className="min-h-4 text-xs text-muted-foreground">
        {saving === 'saving'
          ? 'Đang lưu…'
          : saving === 'saved'
            ? 'Đã lưu. Áp dụng từ lượt nói sau.'
            : ''}
        {saving === 'failed' && <span className="text-destructive">{MODE_SAVE_ERROR}</span>}
      </p>
    </fieldset>
  );
}
