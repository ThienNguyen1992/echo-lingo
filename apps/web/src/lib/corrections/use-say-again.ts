'use client';

import type { CustomAssessmentResult } from '@echo-lingo/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api-client';
import { sayAgain } from '@/lib/corrections/say-again';
import {
  assessErrorMessage,
  MAX_RECORD_SECONDS,
  micProblemMessage,
} from '@/lib/pronunciation/labels';
import { TOO_SHORT_HINT } from '@/lib/voice/mic-errors';
import type { RecorderEvent } from '@/lib/voice/recorder';
import { useRecorder } from '@/lib/voice/use-recorder';

function failureNotice(error: unknown): string {
  const api = error instanceof ApiError ? error : null;
  return assessErrorMessage(api?.status ?? 0, api?.body?.code, api?.message);
}

/**
 * T056: record the corrected sentence and have it scored. The recording lives in memory for the
 * request only (FR-025). A newer try makes an older answer that arrives late irrelevant, and a
 * failure only shows a notice: the conversation is not touched.
 */
export function useSayAgain(sentence: string) {
  const [result, setResult] = useState<CustomAssessmentResult | null>(null);
  const [scoring, setScoring] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const attempt = useRef(0);

  const submit = useCallback(
    async (blob: Blob) => {
      const mine = ++attempt.current;
      setResult(null);
      setNotice(null);
      setScoring(true);
      try {
        const scored = await sayAgain(blob, sentence);
        if (mine === attempt.current) setResult(scored);
      } catch (error) {
        if (mine === attempt.current) setNotice(failureNotice(error));
      } finally {
        if (mine === attempt.current) setScoring(false);
      }
    },
    [sentence],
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
    setResult(null);
    start();
  }, [recording, stop, start]);

  return { result, scoring, notice, recorder, recording, toggle };
}
