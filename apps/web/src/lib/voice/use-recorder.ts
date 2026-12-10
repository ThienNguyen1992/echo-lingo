'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { isRecordingSupported, Recorder } from './recorder';
import type { RecorderEnv, RecorderEvent, RecorderStatus } from './recorder';

/** The real browser for the recorder (undefined pieces mean "not supported"). */
function browserEnv(): RecorderEnv {
  const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
  return {
    getUserMedia: devices?.getUserMedia ? (c) => devices.getUserMedia(c) : undefined,
    MediaRecorder:
      typeof MediaRecorder === 'undefined'
        ? undefined
        : (MediaRecorder as unknown as RecorderEnv['MediaRecorder']),
    now: () => performance.now(),
    setTimeout: (callback, ms) => window.setTimeout(callback, ms),
    clearTimeout: (handle) => window.clearTimeout(handle as number),
    makeBlob: (chunks, mime) => new Blob(chunks as BlobPart[], { type: mime }),
  };
}

export interface UseRecorder {
  /** Undefined until mounted; false when the browser cannot record (hide the speak button). */
  supported: boolean | undefined;
  status: RecorderStatus;
  /** Loudness 0..1 while recording (for the level bar). */
  level: number;
  /** Whole seconds recorded so far. */
  seconds: number;
  start(): void;
  stop(): void;
  discard(): void;
}

/**
 * T034: MediaRecorder (webm/opus where available) with a level meter. The rules live in
 * `Recorder`; this hook gives it the browser and the React state.
 */
export function useRecorder(onEvent: (event: RecorderEvent) => void): UseRecorder {
  const [supported, setSupported] = useState<boolean | undefined>(undefined);
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<Recorder | null>(null);
  const handler = useRef(onEvent);

  useEffect(() => {
    handler.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    const env = browserEnv();
    setSupported(isRecordingSupported(env));
    recorder.current = new Recorder(env, (event) => handler.current(event), setStatus);
    return () => {
      recorder.current?.discard();
    };
  }, []);

  // While recording: seconds counter and loudness (AudioContext analyser on the same stream).
  useEffect(() => {
    if (status !== 'recording') {
      setLevel(0);
      setSeconds(0);
      return;
    }
    const startedAt = performance.now();
    const tick = window.setInterval(
      () => setSeconds(Math.floor((performance.now() - startedAt) / 1000)),
      250,
    );
    return () => window.clearInterval(tick);
  }, [status]);

  useEffect(() => {
    if (status !== 'recording') return;
    let frame = 0;
    let context: AudioContext | undefined;
    let cancelled = false;
    void (async () => {
      try {
        const stream = recorder.current?.micStream as MediaStream | undefined;
        if (!stream || cancelled) return;
        context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        context.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const loop = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
          setLevel(Math.min(1, peak / 64));
          frame = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        // No meter: the recording itself is not affected.
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      void context?.close();
    };
  }, [status]);

  const start = useCallback(() => void recorder.current?.start(), []);
  const stop = useCallback(() => recorder.current?.stop(), []);
  const discard = useCallback(() => recorder.current?.discard(), []);
  return { supported, status, level, seconds, start, stop, discard };
}
