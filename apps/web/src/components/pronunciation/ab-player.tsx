'use client';

import { Loader2, Play, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { BUTTON } from '@/components/pronunciation/styles';
import { AB_STEPS, playInOrder } from '@/lib/pronunciation/ab-sequence';
import type { PlayOne } from '@/lib/pronunciation/ab-sequence';
import { COMPARE_BUTTON, COMPARE_STOP, MODEL_UNAVAILABLE } from '@/lib/pronunciation/labels';

/** One clip through an `<audio>` element; stopping pauses it and ends the wait with an abort. */
const playOne: PlayOne = (url, signal) =>
  new Promise<void>((resolve, reject) => {
    const audio = new Audio(url);
    const abort = () => {
      audio.pause();
      reject(Object.assign(new Error('stopped'), { name: 'AbortError' }));
    };
    signal.addEventListener('abort', abort, { once: true });
    audio.onended = () => {
      signal.removeEventListener('abort', abort);
      resolve();
    };
    audio.onerror = () => {
      signal.removeEventListener('abort', abort);
      reject(new Error('the clip could not be played'));
    };
    audio.play().catch((error: unknown) => {
      signal.removeEventListener('abort', abort);
      reject(error);
    });
  });

interface AbPlayerProps {
  /** The learner's recording (a blob address). */
  ownUrl: string;
  /** The model reading's address, made on demand; null when it cannot be made. */
  ensureModel(): Promise<string | null>;
}

/**
 * T059 (FR-010): one button plays the model, then the learner's recording, then the model again,
 * so the two can be heard back to back; the same button stops it at any moment.
 */
export function AbPlayer({ ownUrl, ensureModel }: AbPlayerProps) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const start = async () => {
    const mine = new AbortController();
    controller.current = mine;
    setNotice(null);
    setState('loading');
    try {
      const model = await ensureModel();
      if (mine.signal.aborted) return;
      if (!model) return setNotice(MODEL_UNAVAILABLE);
      setState('playing');
      await playInOrder([model, ownUrl, model], playOne, mine.signal, setStep);
    } catch {
      if (!mine.signal.aborted) setNotice('Không phát được âm thanh lúc này. Hãy thử lại.');
    } finally {
      if (controller.current === mine) setState('idle');
    }
  };

  const playing = state !== 'idle';
  return (
    <div className="flex flex-col items-start gap-2">
      {playing ? (
        <button type="button" className={BUTTON} onClick={() => controller.current?.abort()}>
          <Square className="size-4" aria-hidden />
          {COMPARE_STOP}
        </button>
      ) : (
        <button type="button" className={BUTTON} onClick={() => void start()}>
          <Play className="size-4" aria-hidden />
          {COMPARE_BUTTON}
        </button>
      )}
      {state === 'loading' && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Đang chuẩn bị giọng mẫu…
        </p>
      )}
      {state === 'playing' && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang phát: {AB_STEPS[step]} ({step + 1}/{AB_STEPS.length})
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
