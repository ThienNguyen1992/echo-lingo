'use client';

import type { VoiceId } from '@echo-lingo/contracts';
import { Volume2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { card } from '@/components/onboarding/choices';
import { VOICE_COPY, VOICE_GROUPS, voiceSampleUrl } from '@/lib/settings-copy';

/**
 * T035 (FR-015): chọn giọng đọc của bạn AI theo hai nhóm giọng Anh–Mỹ và Anh–Anh (mỗi giọng có
 * nút nghe thử `/voices/<id>.ogg`). Thiếu file mẫu vẫn báo rõ và cho phép chọn bình thường.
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
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-1 font-medium">Giọng đọc của AI</legend>
      {VOICE_GROUPS.map((group) => (
        <div
          key={group.accent}
          role="group"
          aria-label={group.label}
          data-accent={group.accent}
          className="flex flex-col gap-2"
        >
          <p className="text-xs font-medium text-muted-foreground">{group.label}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {group.voices.map((voice) => (
              <VoiceRow
                key={voice}
                voice={voice}
                selected={value === voice}
                onSelect={onChange}
                onPlay={play}
              />
            ))}
          </div>
        </div>
      ))}
      {failed && (
        <p role="status" className="text-sm text-muted-foreground">
          Chưa nghe thử được giọng {VOICE_COPY[failed]}. Bạn vẫn có thể chọn và lưu.
        </p>
      )}
    </fieldset>
  );
}

function VoiceRow({
  voice,
  selected,
  onSelect,
  onPlay,
}: {
  voice: VoiceId;
  selected: boolean;
  onSelect: (voice: VoiceId) => void;
  onPlay: (voice: VoiceId) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className={`${card} flex-1 items-center`}>
        <input
          type="radio"
          name="preferredVoice"
          value={voice}
          checked={selected}
          onChange={() => onSelect(voice)}
        />
        <span>{VOICE_COPY[voice]}</span>
      </label>
      <button
        type="button"
        onClick={() => void onPlay(voice)}
        aria-label={`Nghe thử ${VOICE_COPY[voice]}`}
        className="rounded-lg border bg-card p-2 hover:bg-accent"
      >
        <Volume2 aria-hidden className="size-4" />
      </button>
    </div>
  );
}
