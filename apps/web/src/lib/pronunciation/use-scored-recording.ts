'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api-client';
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
 * Record one sentence and have it scored by `score`. A newer attempt makes an older answer that
 * arrives late irrelevant, and a failure only shows a notice.
 */
export function useScoredRecording<Result>(score: (blob: Blob) => Promise<Result>) {
  const [result, setResult] = useState<Result | null>(null);
  const [scoring, setScoring] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const attempt = useRef(0);

  /** Forgets the last answer, and one that is still on its way. */
  const reset = useCallback(() => {
    attempt.current += 1;
    setResult(null);
    setNotice(null);
    setScoring(false);
  }, []);

  const submit = useCallback(
    async (blob: Blob) => {
      const mine = ++attempt.current;
      setResult(null);
      setNotice(null);
      setScoring(true);
      try {
        const scored = await score(blob);
        if (mine === attempt.current) setResult(scored);
      } catch (error) {
        if (mine === attempt.current) setNotice(failureNotice(error));
      } finally {
        if (mine === attempt.current) setScoring(false);
      }
    },
    [score],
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
    },
    [],
  );

  const toggle = useCallback(() => {
    if (recording) return stop();
    setNotice(null);
    start();
  }, [recording, stop, start]);

  return { result, scoring, notice, recorder, recording, toggle, reset };
}

/** What the record button and the progress line need of an attempt. */
export type RecordingAttempt = Omit<ReturnType<typeof useScoredRecording>, 'reset'>;
