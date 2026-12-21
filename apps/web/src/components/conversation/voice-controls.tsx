'use client';

import { Me } from '@echo-lingo/contracts';
import type { SpeechRate, UpdateProfileRequest, VoiceId } from '@echo-lingo/contracts';
import { SlidersHorizontal, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { apiPatch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { authErrorMessage } from '@/lib/auth/messages';
import { sessionUpdated } from '@/lib/auth-store';
import { SPEED_COPY, VOICE_COPY, VOICE_GROUPS, voiceSampleUrl } from '@/lib/settings-copy';
import { fetchVoiceSample } from '@/lib/voice/voice-sample';

type Saving = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * T078 (FR-019): the partner's voice and speed from the conversation screen. They are the same
 * two values as the profile page: a change is saved with `PATCH /api/users/me` and applies from
 * the next spoken reply. Each voice has a sample to hear first, at the speed chosen now.
 */
export function VoiceControls() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<Saving>('idle');
  const [note, setNote] = useState<string | null>(null);
  const sample = useRef<{ audio: HTMLAudioElement; url: string | null } | null>(null);
  useEffect(() => () => stopSample(sample), []);
  if (!user) return null;
  const { preferredVoice, speechRate } = user.profile;

  async function save(changes: Pick<UpdateProfileRequest, 'preferredVoice' | 'speechRate'>) {
    setSaving('saving');
    setNote(null);
    try {
      sessionUpdated({ user: await apiPatch('/api/users/me', changes, Me) });
      setSaving('saved');
    } catch (error) {
      setSaving('failed');
      setNote(authErrorMessage(error));
    }
  }

  async function play(voice: VoiceId) {
    setNote(null);
    stopSample(sample);
    const url = await fetchVoiceSample(voice, speechRate);
    const audio = new Audio(url ?? voiceSampleUrl(voice));
    sample.current = { audio, url };
    try {
      await audio.play();
    } catch {
      setNote(`Chưa nghe thử được giọng ${VOICE_COPY[voice]}. Bạn vẫn có thể chọn.`);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="voice-controls-panel"
        onClick={() => setOpen(!open)}
        className="flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium hover:bg-accent"
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        Giọng và tốc độ
      </button>
      {open && (
        <div
          id="voice-controls-panel"
          role="group"
          aria-label="Giọng và tốc độ của bạn AI"
          className="absolute right-0 z-10 mt-2 flex w-72 flex-col gap-3 rounded-lg border bg-card p-3 text-sm shadow-md"
        >
          <VoiceChoice
            value={preferredVoice}
            onChoose={(v) => void save({ preferredVoice: v })}
            onPlay={(v) => void play(v)}
          />
          <SpeedChoice value={speechRate} onChoose={(s) => void save({ speechRate: s })} />
          <p role="status" className="min-h-4 text-xs text-muted-foreground">
            {note ??
              (saving === 'saving'
                ? 'Đang lưu…'
                : saving === 'saved'
                  ? 'Đã lưu. Áp dụng từ câu trả lời sau.'
                  : '')}
          </p>
        </div>
      )}
    </div>
  );
}

function stopSample(sample: { current: { audio: HTMLAudioElement; url: string | null } | null }) {
  const playing = sample.current;
  sample.current = null;
  if (!playing) return;
  playing.audio.pause();
  if (playing.url) URL.revokeObjectURL(playing.url);
}

function VoiceChoice({
  value,
  onChoose,
  onPlay,
}: {
  value: VoiceId;
  onChoose: (voice: VoiceId) => void;
  onPlay: (voice: VoiceId) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium">Giọng đọc</legend>
      {VOICE_GROUPS.map((group) => (
        <div key={group.accent} className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">{group.label}</p>
          {group.voices.map((voice) => (
            <div key={voice} className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-2">
                <input
                  type="radio"
                  name="conversationVoice"
                  value={voice}
                  checked={value === voice}
                  onChange={() => onChoose(voice)}
                />
                {VOICE_COPY[voice]}
              </label>
              <button
                type="button"
                onClick={() => onPlay(voice)}
                aria-label={`Nghe thử ${VOICE_COPY[voice]}`}
                className="rounded-lg border bg-card p-1.5 hover:bg-accent"
              >
                <Volume2 className="size-4" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      ))}
    </fieldset>
  );
}

function SpeedChoice({
  value,
  onChoose,
}: {
  value: SpeechRate;
  onChoose: (speed: SpeechRate) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium">Tốc độ nói</legend>
      {(Object.keys(SPEED_COPY) as SpeechRate[]).map((speed) => (
        <label key={speed} className="flex items-center gap-2">
          <input
            type="radio"
            name="conversationSpeed"
            value={speed}
            checked={value === speed}
            onChange={() => onChoose(speed)}
          />
          {SPEED_COPY[speed]}
        </label>
      ))}
    </fieldset>
  );
}
