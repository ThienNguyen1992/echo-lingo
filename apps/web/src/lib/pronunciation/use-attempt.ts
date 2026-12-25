'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { assess } from '@/lib/pronunciation/api';
import { useScoredRecording } from '@/lib/pronunciation/use-scored-recording';

/**
 * One learner's attempts at one sentence: record, send to scoring, keep the last recording to play
 * back (in memory only, nothing is stored), and throw it away on request.
 */
export function useAttempt(sentenceId: string, beforeRecording: () => void) {
  const [ownUrl, setOwnUrl] = useState<string | null>(null);
  const url = useRef<string | null>(null);

  const keepRecording = useCallback((blob: Blob | null) => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = blob ? URL.createObjectURL(blob) : null;
    setOwnUrl(url.current);
  }, []);

  const score = useCallback(
    (blob: Blob) => {
      keepRecording(blob);
      return assess(blob, sentenceId);
    },
    [sentenceId, keepRecording],
  );
  const { reset, toggle: toggleRecording, ...attempt } = useScoredRecording(score);
  const { recording } = attempt;

  const forget = useCallback(() => {
    reset();
    keepRecording(null);
  }, [reset, keepRecording]);

  useEffect(
    () => () => {
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  const toggle = useCallback(() => {
    if (!recording) beforeRecording();
    toggleRecording();
  }, [recording, toggleRecording, beforeRecording]);

  return { ...attempt, ownUrl, toggle, forget };
}
