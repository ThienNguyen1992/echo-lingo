'use client';

import { Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';
import { fetchVoiceSample } from '@/lib/voice/voice-sample';

/**
 * T033 (FR-007): a small speaker button that says one target word in the learner's chosen voice
 * and speed (speech-svc through the gateway). When the sound cannot be made it says so; the word
 * stays readable.
 */
export function WordSpeaker({ word, label }: { word: string; label?: string }) {
  const { user } = useAuth();
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const current = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  useEffect(() => () => stop(current), []);

  async function play() {
    if (!user) return;
    stop(current);
    setState('loading');
    const url = await fetchVoiceSample(
      user.profile.preferredVoice,
      user.profile.speechRate,
      undefined,
      word,
    );
    if (!url) return setState('failed');
    const audio = new Audio(url);
    current.current = { audio, url };
    try {
      await audio.play();
      setState('idle');
    } catch {
      setState('failed');
    }
  }

  return (
    <button
      type="button"
      onClick={() => void play()}
      disabled={state === 'loading'}
      aria-label={label ?? `Nghe từ ${word}`}
      title={state === 'failed' ? 'Chưa nghe được lúc này' : (label ?? `Nghe từ ${word}`)}
      className="rounded-lg p-1 text-muted-foreground hover:bg-accent disabled:opacity-50"
    >
      <Volume2 className="size-4" aria-hidden />
    </button>
  );
}

function stop(current: { current: { audio: HTMLAudioElement; url: string } | null }) {
  const playing = current.current;
  if (!playing) return;
  playing.audio.pause();
  URL.revokeObjectURL(playing.url);
  current.current = null;
}
