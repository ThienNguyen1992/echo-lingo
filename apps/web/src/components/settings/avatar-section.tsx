'use client';

import { useId, useState } from 'react';

import { card } from '@/components/onboarding/choices';
import { AVATAR_CHOICES, AVATAR_CHOICE_COPY } from '@/lib/avatar/avatar-choice';
import type { AvatarChoice } from '@/lib/avatar/avatar-choice';
import { useAvatarChoice } from '@/lib/avatar/use-avatar-choice';

/**
 * T030 (FR-016): lựa chọn kiểu nhân vật AI (Tự động / 3D / 2D) lưu theo thiết bị (`echo.avatar`).
 */
export function AvatarSection() {
  const { choice, setChoice } = useAvatarChoice();
  const group = useId();
  const [saved, setSaved] = useState(false);

  const pick = (next: AvatarChoice) => {
    setChoice(next);
    setSaved(true);
  };

  return (
    <fieldset className="flex flex-col gap-2" aria-label="Nhân vật">
      <legend className="mb-2 font-medium">Kiểu nhân vật trên thiết bị này</legend>
      <div className="grid gap-3 md:grid-cols-3">
        {AVATAR_CHOICES.map((option) => (
          <label key={option} className={card}>
            <input
              type="radio"
              name={`avatar-choice-${group}`}
              value={option}
              checked={choice === option}
              onChange={() => pick(option)}
              aria-label={AVATAR_CHOICE_COPY[option].label}
              aria-describedby={`${group}-${option}`}
              className="mt-1"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium">{AVATAR_CHOICE_COPY[option].label}</span>
              <span id={`${group}-${option}`} className="text-sm text-muted-foreground">
                {AVATAR_CHOICE_COPY[option].description}
              </span>
            </span>
          </label>
        ))}
      </div>
      {saved && <p className="text-xs text-muted-foreground">Đã áp dụng cho thiết bị này.</p>}
    </fieldset>
  );
}
