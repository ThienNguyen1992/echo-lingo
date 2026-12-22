'use client';

import { useCallback } from 'react';

import { sayAgain } from '@/lib/corrections/say-again';
import { useScoredRecording } from '@/lib/pronunciation/use-scored-recording';

/**
 * T056: record the corrected sentence and have it scored. The recording lives in memory for the
 * request only (FR-025), and a failure only shows a notice: the conversation is not touched.
 */
export function useSayAgain(sentence: string) {
  const score = useCallback((blob: Blob) => sayAgain(blob, sentence), [sentence]);
  const { reset, toggle: toggleRecording, ...attempt } = useScoredRecording(score);
  const { recording } = attempt;

  const toggle = useCallback(() => {
    if (!recording) reset();
    toggleRecording();
  }, [recording, reset, toggleRecording]);

  return { ...attempt, toggle };
}
