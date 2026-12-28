'use client';

import { SESSION_LENGTHS_MIN } from '@echo-lingo/contracts';
import { useId } from 'react';

import { useSessionLength } from '@/lib/mc/use-session-length';

/**
 * Feature 009 (US1): how long the next conversation lasts, 5, 10, 15 or 20 minutes. It is a setting of this
 * device; every way of starting a conversation sends the chosen length with `POST /api/sessions`.
 */
export function SessionLengthPicker() {
  const [length, setLength] = useSessionLength();
  const group = useId();
  return (
    <fieldset className="flex flex-wrap items-center gap-3">
      <legend className="sr-only">Thời lượng buổi học</legend>
      <span aria-hidden className="text-sm font-medium">
        Thời lượng
      </span>
      <div className="flex gap-2">
        {SESSION_LENGTHS_MIN.map((minutes) => (
          <label
            key={minutes}
            className="flex cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-2"
          >
            <input
              type="radio"
              name={`session-length-${group}`}
              value={minutes}
              checked={length === minutes}
              onChange={() => setLength(minutes)}
              aria-label={`${minutes} phút`}
              className="sr-only"
            />
            {minutes} phút
          </label>
        ))}
      </div>
    </fieldset>
  );
}
