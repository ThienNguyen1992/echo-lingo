'use client';

import { useEffect, useRef } from 'react';

import type { AvatarRenderer } from './avatar-renderer';

import { mouthLevel } from '@/lib/avatar/mouth-level';
import type { AudioQueuePlayer } from '@/lib/voice/audio-queue-player';

const EMPTY_SAMPLES = new Uint8Array(0);

interface FrameLoopOptions {
  renderer: AvatarRenderer | null;
  player: Pick<AudioQueuePlayer, 'analyser'>;
  speaking: boolean;
}

function attachFrameLoop(
  renderer: AvatarRenderer,
  playerRef: { current: Pick<AudioQueuePlayer, 'analyser'> },
  speakingRef: { current: boolean },
): () => void {
  let rafId = 0;
  let level = 0;
  let lastTime = performance.now();
  let buffer = EMPTY_SAMPLES;

  const resetMouth = () => {
    if (level === 0) return;
    level = 0;
    renderer.setMouth(0);
  };

  const nextSampleLevel = (dtMs: number): number => {
    const analyser = playerRef.current.analyser;
    if (!speakingRef.current || !analyser) {
      return mouthLevel({ previous: level, samples: EMPTY_SAMPLES, active: false, dtMs });
    }
    if (buffer.length !== analyser.fftSize) buffer = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(buffer);
    return mouthLevel({ previous: level, samples: buffer, active: true, dtMs });
  };

  const step = (now: number) => {
    if (document.visibilityState === 'hidden') {
      rafId = 0;
      resetMouth();
      return;
    }
    const next = nextSampleLevel(now - lastTime);
    lastTime = now;
    if (next !== level) {
      level = next;
      renderer.setMouth(next);
    }
    rafId = requestAnimationFrame(step);
  };

  const start = () => {
    if (rafId || document.visibilityState === 'hidden') return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(step);
  };

  const onVisibility = () => {
    if (document.visibilityState !== 'hidden') return start();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    resetMouth();
  };

  document.addEventListener('visibilitychange', onVisibility);
  start();
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    if (rafId) cancelAnimationFrame(rafId);
    renderer.setMouth(0);
  };
}

/**
 * T027: đọc dữ liệu âm lượng từ `AudioQueuePlayer.analyser` theo từng khung hình để cập nhật miệng
 * của nhân vật, và dừng hẳn vòng lặp khi tab bị ẩn (`visibilitychange`).
 */
export function useAvatarFrame({ renderer, player, speaking }: FrameLoopOptions): void {
  const speakingRef = useRef(speaking);
  const playerRef = useRef(player);
  speakingRef.current = speaking;
  playerRef.current = player;

  useEffect(() => {
    if (!renderer) return;
    return attachFrameLoop(renderer, playerRef, speakingRef);
  }, [renderer]);
}
