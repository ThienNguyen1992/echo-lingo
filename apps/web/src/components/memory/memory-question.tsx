'use client';

import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';
import { updateMemoryEnabled } from '@/lib/memory/api';
import { MEMORY_COPY as COPY } from '@/lib/memory/copy';

/**
 * T025 (feature 016, FR-015, research R11): asks once whether the partner may remember. Showing it
 * saves "off", so leaving without a choice keeps memory off and the question does not come back.
 */
export function MemoryQuestion() {
  const neverAsked = useAuth().user?.profile.memoryEnabled === null;
  const [state, setState] = useState<'asking' | 'saving' | 'saveFailed' | 'turnedOn' | 'closed'>(
    neverAsked ? 'asking' : 'closed',
  );
  const asked = useRef<Promise<void>>(undefined);

  useEffect(() => {
    // When this fails the profile still says "never asked", and the next visit asks again.
    if (neverAsked) asked.current = updateMemoryEnabled(false).catch(() => undefined);
  }, [neverAsked]);

  async function turnOn() {
    setState('saving');
    try {
      // The "off" of showing the question must not arrive after this "on".
      await asked.current;
      await updateMemoryEnabled(true);
      setState('turnedOn');
    } catch {
      setState('saveFailed');
    }
  }

  if (state === 'closed') return null;
  if (state === 'turnedOn') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {COPY.turnedOn}
      </p>
    );
  }
  return (
    <section
      aria-labelledby="memory-question"
      className="flex flex-col gap-3 rounded-lg border bg-card p-5"
    >
      <h2 id="memory-question" className="text-lg font-medium">
        {COPY.questionTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{COPY.question}</p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void turnOn()}
          disabled={state === 'saving'}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {COPY.turnOn}
        </button>
        <button
          type="button"
          onClick={() => setState('closed')}
          disabled={state === 'saving'}
          className="rounded-lg border bg-card px-4 py-2 text-sm hover:bg-accent disabled:opacity-50"
        >
          {COPY.later}
        </button>
      </div>
      {state === 'saveFailed' && (
        <p role="alert" className="text-sm text-destructive">
          {COPY.saveFailed}
        </p>
      )}
    </section>
  );
}
