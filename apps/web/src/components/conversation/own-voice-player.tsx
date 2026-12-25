'use client';

import { Play, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { fetchOwnRecording } from '@/lib/voice/own-recording';

type PlayerState = 'idle' | 'loading' | 'playing' | 'gone';

/**
 * T094 (FR-023): "listen to my own voice" next to a spoken message that has a kept recording. The
 * sound is fetched when the button is pressed; when the server answers that it is gone (expired
 * or deleted) the control disappears for good.
 */
export function OwnVoicePlayer({ sessionId, messageId }: { sessionId: string; messageId: string }) {
  const [state, setState] = useState<PlayerState>('idle');
  const playing = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);

  const stop = () => {
    const current = playing.current;
    playing.current = null;
    if (!current) return;
    current.audio.pause();
    URL.revokeObjectURL(current.url);
  };
  useEffect(() => stop, []);

  async function toggle() {
    if (state === 'playing') {
      stop();
      setState('idle');
      return;
    }
    setState('loading');
    const url = await fetchOwnRecording(sessionId, messageId);
    if (!url) return setState('gone');
    const audio = new Audio(url);
    playing.current = { audio, url };
    audio.onended = () => {
      stop();
      setState('idle');
    };
    try {
      await audio.play();
      setState('playing');
    } catch {
      stop();
      setState('idle');
    }
  }

  if (state === 'gone') return null;
  const Icon = state === 'playing' ? Square : Play;
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={state === 'loading'}
      aria-label={state === 'playing' ? 'Dừng nghe giọng của bạn' : 'Nghe lại giọng của bạn'}
      className="flex items-center gap-1 rounded border px-1.5 py-0.5 hover:bg-accent disabled:opacity-50"
    >
      <Icon className="size-3" aria-hidden />
      Giọng của bạn
    </button>
  );
}
