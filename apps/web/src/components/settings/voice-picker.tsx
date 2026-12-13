'use client';

import { VOICE_IDS } from '@echo-lingo/contracts';
import type { VoiceId } from '@echo-lingo/contracts';
import { Volume2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { card } from '@/components/onboarding/choices';
import { VOICE_COPY, voiceSampleUrl } from '@/lib/settings-copy';

/**
 * FR-014: pick the AI partner's voice after listening to a short sample. If a sample cannot be
 * played (file missing, browser refuses) the learner is told so and can still choose and save.
 */
export function VoicePicker({
  value,
  onChange,
}: {
  value: VoiceId;
  onChange: (voice: VoiceId) => void;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [failed, setFailed] = useState<VoiceId | null>(null);

  async function play(voice: VoiceId) {
    setFailed(null);
    audio.current?.pause();
    const sample = new Audio(voiceSampleUrl(voice));
    audio.current = sample;
    sample.onerror = () => setFailed(voice);
    try {
      await sample.play();
    } catch {
      setFailed(voice);
    }
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">Giọng đọc của AI</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {VOICE_IDS.map((voice) => (
          <div key={voice} className="flex items-center gap-2">
            <label className={`${card} flex-1 items-center`}>
              <input
                type="radio"
                name="preferredVoice"
                value={voice}
                checked={value === voice}
                onChange={() => onChange(voice)}
              />
              <span>{VOICE_COPY[voice]}</span>
            </label>
            <button
              type="button"
              onClick={() => void play(voice)}
              aria-label={`Nghe thử ${VOICE_COPY[voice]}`}
              className="rounded-lg border bg-card p-2 hover:bg-accent"
            >
              <Volume2 aria-hidden className="size-4" />
            </button>
          </div>
        ))}
      </div>
      {failed && (
        <p role="status" className="text-sm text-muted-foreground">
          Chưa nghe thử được giọng {VOICE_COPY[failed]}. Bạn vẫn có thể chọn và lưu.
        </p>
      )}
    </fieldset>
  );
}
