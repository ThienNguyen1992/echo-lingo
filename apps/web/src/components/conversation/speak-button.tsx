'use client';

import { Mic } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';

import { RecordingIndicator } from '@/components/conversation/recording-indicator';
import { cn } from '@/lib/utils';
import {
  DISCARDED_NOTE,
  LIMIT_NOTE,
  micProblemText,
  SPEAK_HINT,
  SPEAK_LABEL,
  TOO_SHORT_HINT,
  UNSUPPORTED_NOTE,
} from '@/lib/voice/mic-errors';
import { spaceStartsRecording } from '@/lib/voice/recorder';
import type { RecorderEvent } from '@/lib/voice/recorder';
import { useRecorder } from '@/lib/voice/use-recorder';

interface SpeakButtonProps {
  /** A reply is running, the screen is not ready, or the conversation has ended. */
  disabled: boolean;
  /** The socket is connected; losing it while recording discards the recording. */
  connected: boolean;
  /** Sends the recording; false when it could not be sent (the socket is down). */
  onRecorded(audio: Blob, mime: string, durationMs: number): boolean;
  /**
   * Pressing while the partner speaks cuts in (FR-018): the voice and the reply stop and the
   * recording starts. Called at the press, before recording begins.
   */
  onInterrupt?(): void;
  /** Thông báo khi trạng thái giữ nút ghi âm bật/tắt (để nhân vật hiển thị "Đang nghe"). */
  onRecordingChange?(recording: boolean): void;
}

/**
 * T035/T071: hold the button (or Space when no text field has focus), talk, release. Under 0.5 s is
 * dropped with a hint; at 60 s it stops by itself; a lost connection discards the recording with
 * a message (nothing half-sent). Pressing it while the partner speaks interrupts the partner. Without microphone support the button is replaced by a note.
 */
export function SpeakButton({
  disabled,
  connected,
  onRecorded,
  onInterrupt,
  onRecordingChange,
}: SpeakButtonProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const heldBySpace = useRef(false);

  const onEvent = useCallback(
    (event: RecorderEvent) => {
      if (event.type === 'problem') return setNotice(micProblemText(event.problem));
      if (event.type === 'tooShort') return setNotice(TOO_SHORT_HINT);
      const sent = onRecorded(event.blob as Blob, event.mime, event.durationMs);
      setNotice(!sent ? DISCARDED_NOTE : event.hitLimit ? LIMIT_NOTE : null);
    },
    [onRecorded],
  );
  const recorder = useRecorder(onEvent);
  const { supported, status, level, seconds, start, stop, discard } = recorder;
  const recording = status === 'recording';

  useEffect(() => {
    onRecordingChange?.(recording);
  }, [recording, onRecordingChange]);

  const begin = useCallback(() => {
    if (disabled || !connected) return;
    setNotice(null);
    onInterrupt?.();
    start();
  }, [disabled, connected, start, onInterrupt]);

  // The connection dropped while recording: throw the recording away and say so.
  useEffect(() => {
    if (connected || status === 'idle') return;
    discard();
    setNotice(DISCARDED_NOTE);
  }, [connected, status, discard]);

  // Space = hold to talk, but only when no text field has focus (typing a space still works).
  useEffect(() => {
    if (!supported) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey)
        return;
      if (!spaceStartsRecording(document.activeElement as HTMLElement | null)) return;
      event.preventDefault();
      if (heldBySpace.current || disabled) return;
      heldBySpace.current = true;
      begin();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || !heldBySpace.current) return;
      event.preventDefault();
      heldBySpace.current = false;
      stop();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [supported, disabled, begin, stop]);

  if (supported === undefined) return null;
  if (!supported) {
    return (
      <p role="note" className="text-xs text-muted-foreground">
        {UNSUPPORTED_NOTE}
      </p>
    );
  }

  const press = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    try {
      // Keeps the release even when the pointer leaves the button while held.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // No capture (e.g. a synthetic event): the release on the button still ends the clip.
    }
    begin();
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        aria-label={SPEAK_LABEL}
        aria-pressed={recording}
        title={SPEAK_HINT}
        disabled={disabled || !connected}
        onPointerDown={press}
        onPointerUp={stop}
        onPointerCancel={stop}
        onContextMenu={(event) => event.preventDefault()}
        className={cn(
          'flex h-10 touch-none select-none items-center gap-2 rounded-lg border bg-card px-4 text-sm font-medium disabled:opacity-50',
          recording ? 'border-destructive bg-destructive text-white' : 'hover:bg-accent',
        )}
      >
        <Mic className="size-4" aria-hidden />
        {recording ? 'Thả ra để gửi' : SPEAK_LABEL}
      </button>
      {recording && <RecordingIndicator level={level} seconds={seconds} />}
      {notice && (
        <p role="status" className="max-w-xs text-xs text-muted-foreground">
          {notice}
        </p>
      )}
    </div>
  );
}
