'use client';

import { Volume2 } from 'lucide-react';

/**
 * T077 (FR-019): "listen again" under a partner reply, also in a conversation opened from
 * History. Speaks the stored reply in the voice and speed the learner has now; starting it stops
 * any other playback. Disabled while a reply is being written (it would cut that reply off).
 */
export function ListenAgain({ onListen, disabled }: { onListen: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onListen}
      disabled={disabled}
      aria-label="Nghe lại câu trả lời này"
      title="Nghe lại"
      className="flex items-center gap-1 rounded border px-1.5 py-0.5 hover:bg-accent disabled:opacity-50"
    >
      <Volume2 className="size-3" aria-hidden />
      Nghe lại
    </button>
  );
}
