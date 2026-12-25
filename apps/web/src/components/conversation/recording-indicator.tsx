import { MAX_RECORDING_MS } from '@/lib/voice/recorder';

interface RecordingIndicatorProps {
  /** Loudness 0..1. */
  level: number;
  /** Whole seconds recorded so far. */
  seconds: number;
  /** The longest recording in seconds (default: the 60 s of a spoken turn). */
  limitSeconds?: number;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** T035: shown while the speak button is held — a level bar and the seconds against the 60 s limit. */
export function RecordingIndicator({ level, seconds, limitSeconds }: RecordingIndicatorProps) {
  const limit = limitSeconds ?? MAX_RECORDING_MS / 1000;
  return (
    <div role="status" aria-label="Đang ghi âm" className="flex items-center gap-3 text-sm">
      <span className="relative flex size-2.5" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-destructive opacity-75" />
        <span className="relative inline-flex size-2.5 rounded-full bg-destructive" />
      </span>
      <div
        role="meter"
        aria-label="Âm lượng"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(level * 100)}
        className="h-2 w-28 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-75"
          style={{ width: `${Math.round(level * 100)}%` }}
        />
      </div>
      <span className="tabular-nums text-muted-foreground">
        {clock(seconds)} / {clock(limit)}
      </span>
    </div>
  );
}
