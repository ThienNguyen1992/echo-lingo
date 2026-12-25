'use client';

import { useCallback, useRef, useState } from 'react';

import { addAttempt, emptyAttempts } from '@/lib/pronunciation/attempts';
import type { AttemptRecord } from '@/lib/pronunciation/attempts';

interface Scored {
  quality: string;
  overall: number | null;
}

/**
 * The list of this visit's scored attempts, in order. Held in state only: nothing is written
 * anywhere, and it is gone when the page is left. The same answer is never listed twice.
 */
export function useAttempts() {
  const [attempts, setAttempts] = useState<AttemptRecord[]>(emptyAttempts);
  const seen = useRef(new WeakSet<object>());

  const record = useCallback((sentenceId: string, answer: Scored) => {
    if (seen.current.has(answer)) return;
    seen.current.add(answer);
    setAttempts((list) => addAttempt(list, sentenceId, answer));
  }, []);

  return { attempts, record };
}
