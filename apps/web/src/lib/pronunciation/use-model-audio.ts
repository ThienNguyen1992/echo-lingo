'use client';

import type { VoiceId } from '@echo-lingo/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

import { modelAudio, MODEL_VOICE } from '@/lib/pronunciation/api';

export type ModelSpeed = 'normal' | 'slow';
export type ModelState = 'idle' | 'loading' | 'playing' | 'failed';

/**
 * Plays the model reading of a text (sentence or word) at normal or slow speed. Each speed is made
 * once and kept for the visit (speech-svc caches too); everything is released on leaving.
 */
export function useModelAudio(text: string, voice: VoiceId = MODEL_VOICE) {
  const [state, setState] = useState<ModelState>('idle');
  const [speed, setSpeed] = useState<ModelSpeed | null>(null);
  const urls = useRef(new Map<ModelSpeed, string>());
  const playing = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);

  const stop = useCallback(() => {
    request.current += 1;
    playing.current?.pause();
    playing.current = null;
    setState('idle');
    setSpeed(null);
  }, []);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const kept = urls.current;
    return () => {
      alive.current = false;
      request.current += 1;
      playing.current?.pause();
      for (const url of kept.values()) URL.revokeObjectURL(url);
      kept.clear();
    };
  }, []);

  /** The sound of the text at a speed: made once, then kept until the page is left. */
  const ensure = useCallback(
    async (wanted: ModelSpeed): Promise<string | null> => {
      const kept = urls.current.get(wanted);
      if (kept) return kept;
      const url = await modelAudio(text, wanted, voice);
      if (!url) return null;
      if (!alive.current) {
        URL.revokeObjectURL(url);
        return null;
      }
      urls.current.set(wanted, url);
      return url;
    },
    [text, voice],
  );

  const play = useCallback(
    async (wanted: ModelSpeed) => {
      playing.current?.pause();
      const mine = ++request.current;
      setSpeed(wanted);
      if (!urls.current.has(wanted)) setState('loading');
      const url = await ensure(wanted);
      if (mine !== request.current) return;
      if (!url) return setState('failed');
      const audio = new Audio(url);
      playing.current = audio;
      const done = () => {
        if (mine === request.current) {
          setState('idle');
          setSpeed(null);
        }
      };
      audio.onended = done;
      audio.onerror = () => mine === request.current && setState('failed');
      try {
        setState('playing');
        await audio.play();
      } catch {
        if (mine === request.current) setState('failed');
      }
    },
    [ensure],
  );

  return { state, speed, play, stop, ensure };
}
