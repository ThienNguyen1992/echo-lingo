'use client';

import { Mic } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';

import { RecordingIndicator } from '@/components/conversation/recording-indicator';
import { cn } from '@/lib/utils';
import {
  CANCEL_HINT,
  CANCELLED_NOTE,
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

/** How far the pointer is dragged from the press before releasing cancels. */
const CANCEL_DISTANCE_PX = 80;

function speakButtonText(recording: boolean, draggedAway: boolean): string {
  if (!recording) return SPEAK_LABEL;
  return draggedAway ? 'Thả ra để huỷ' : 'Thả ra để gửi';
}

/**
 * T035/T071: hold the button (or Space when no text field has focus), talk, release. Dragging
 * away before releasing, or pressing Escape, throws the recording away. Under 0.5 s is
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
  const pressedAt = useRef({ x: 0, y: 0 });
  /** The pointer was dragged away while held: releasing now cancels. */
  const [draggedAway, setDraggedAway] = useState(false);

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

  const cancel = useCallback(() => {
    if (status === 'idle') return;
    discard();
    setNotice(CANCELLED_NOTE);
  }, [status, discard]);

  useEffect(() => {
    if (status === 'idle') return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [status, cancel]);

  const begin = useCallback(() => {
    if (disabled || !connected) return;
    setNotice(null);
    setDraggedAway(false);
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
    pressedAt.current = { x: event.clientX, y: event.clientY };
    begin();
  };

  // Measured from the press, not the button's edge: the button moves up when the meter appears.
  const isFar = (event: PointerEvent<HTMLButtonElement>) =>
    Math.hypot(event.clientX - pressedAt.current.x, event.clientY - pressedAt.current.y) >
    CANCEL_DISTANCE_PX;

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="relative">
        {recording && (
          <span
            aria-hidden
            data-testid="speak-ring"
            style={{ '--speak-level': level.toFixed(3) } as CSSProperties}
            className="speak-ring pointer-events-none absolute inset-0 rounded-lg"
          />
        )}
        <button
          type="button"
          aria-label={SPEAK_LABEL}
          aria-pressed={recording}
          title={SPEAK_HINT}
          disabled={disabled || !connected}
          onPointerDown={press}
          onPointerMove={(event) => recording && setDraggedAway(isFar(event))}
          onPointerUp={(event) => (isFar(event) ? cancel() : stop())}
          onPointerCancel={stop}
          onContextMenu={(event) => event.preventDefault()}
          className={cn(
            'relative flex h-10 touch-none select-none items-center gap-2 rounded-lg border bg-card px-4 text-sm font-medium disabled:opacity-50',
            recording ? 'border-destructive bg-destructive text-white' : 'hover:bg-accent',
          )}
        >
          <Mic className="size-4" aria-hidden />
          {speakButtonText(recording, draggedAway)}
        </button>
      </div>
      {recording && (
        <>
          <RecordingIndicator level={level} seconds={seconds} />
          <p className="text-xs text-muted-foreground">{CANCEL_HINT}</p>
        </>
      )}
      {notice && (
        <p role="status" className="max-w-xs text-xs text-muted-foreground">
          {notice}
        </p>
      )}
    </div>
  );
}
