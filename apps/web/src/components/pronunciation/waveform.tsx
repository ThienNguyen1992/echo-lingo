'use client';

import { useEffect, useRef, useState } from 'react';

import { computePeaks } from '@/lib/pronunciation/peaks';

const BARS = 120;
const HEIGHT = 56;

interface Decoded {
  peaks: number[];
  seconds: number;
}

async function decode(url: string): Promise<Decoded> {
  const bytes = await (await fetch(url)).arrayBuffer();
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(bytes);
    return { peaks: computePeaks(audio.getChannelData(0), BARS), seconds: audio.duration };
  } finally {
    void context.close();
  }
}

/**
 * T057 (FR-010): the loudness of the learner's recording over time, drawn on a canvas with no
 * extra library. It is only a picture: when the recording cannot be decoded nothing is shown.
 */
export function Waveform({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [decoded, setDecoded] = useState<Decoded | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDecoded(null);
    decode(url)
      .then((result) => !cancelled && setDecoded(result))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context || !decoded) return;
    context.clearRect(0, 0, element.width, HEIGHT);
    context.fillStyle = getComputedStyle(element).color;
    const step = element.width / decoded.peaks.length;
    decoded.peaks.forEach((peak, index) => {
      const bar = Math.max(2, peak * HEIGHT);
      context.fillRect(index * step, (HEIGHT - bar) / 2, Math.max(1, step - 1), bar);
    });
  }, [decoded]);

  if (!decoded) return null;
  return (
    <figure className="flex flex-col gap-1">
      <canvas
        ref={canvas}
        width={BARS * 4}
        height={HEIGHT}
        role="img"
        aria-label={`Dạng sóng bản ghi của bạn, dài ${decoded.seconds.toFixed(1)} giây`}
        className="h-14 w-full rounded-lg border bg-card text-primary"
      />
      <figcaption className="text-xs text-muted-foreground">Bản ghi của bạn</figcaption>
    </figure>
  );
}
