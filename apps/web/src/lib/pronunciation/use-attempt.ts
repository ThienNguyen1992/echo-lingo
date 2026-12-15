'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api-client';
import { assess } from '@/lib/pronunciation/api';
import type { AssessmentResult } from '@/lib/pronunciation/api';
import {
  assessErrorMessage,
  MAX_RECORD_SECONDS,
  micProblemMessage,
} from '@/lib/pronunciation/labels';
import { TOO_SHORT_HINT } from '@/lib/voice/mic-errors';
import type { RecorderEvent } from '@/lib/voice/recorder';
import { useRecorder } from '@/lib/voice/use-recorder';

/** What went wrong with the scoring call, in words for the learner. */
function failureNotice(error: unknown): string {
  const api = error instanceof ApiError ? error : null;
  return assessErrorMessage(api?.status ?? 0, api?.body?.code, api?.message);
}

/**
 * One learner's attempts at one sentence: record, send to scoring, keep the last recording to play
 * back (in memory only, nothing is stored), and throw it away on request. A newer attempt makes an
 * older answer that arrives late irrelevant.
 */
export function useAttempt(sentenceId: string, beforeRecording: () => void) {
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [scoring, setScoring] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ownUrl, setOwnUrl] = useState<string | null>(null);
  const attempt = useRef(0);
  const url = useRef<string | null>(null);

  const keepRecording = useCallback((blob: Blob | null) => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = blob ? URL.createObjectURL(blob) : null;
    setOwnUrl(url.current);
  }, []);

  const forget = useCallback(() => {
    attempt.current += 1;
    keepRecording(null);
    setResult(null);
    setScoring(false);
  }, [keepRecording]);

  const submit = useCallback(
    async (blob: Blob) => {
      const mine = ++attempt.current;
      keepRecording(blob);
      setResult(null);
      setNotice(null);
      setScoring(true);
      try {
        const scored = await assess(blob, sentenceId);
        if (mine === attempt.current) setResult(scored);
      } catch (error) {
        if (mine === attempt.current) setNotice(failureNotice(error));
      } finally {
        if (mine === attempt.current) setScoring(false);
      }
    },
    [sentenceId, keepRecording],
  );

  const onEvent = useCallback(
    (event: RecorderEvent) => {
      if (event.type === 'problem') setNotice(micProblemMessage(event.problem));
      else if (event.type === 'tooShort') setNotice(TOO_SHORT_HINT);
      else void submit(event.blob as Blob);
    },
    [submit],
  );
  const recorder = useRecorder(onEvent);
  const recording = recorder.status === 'recording';

  // The recording stops by itself at the limit; what was said is scored.
  const { seconds, stop, start } = recorder;
  useEffect(() => {
    if (recording && seconds >= MAX_RECORD_SECONDS) stop();
  }, [recording, seconds, stop]);

  useEffect(
    () => () => {
      attempt.current += 1;
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  const toggle = useCallback(() => {
    if (recording) return stop();
    beforeRecording();
    setNotice(null);
    start();
  }, [recording, stop, start, beforeRecording]);

  return { result, scoring, notice, ownUrl, recorder, recording, toggle, forget };
}
