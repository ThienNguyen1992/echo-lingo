import { MAX_RECORDING_MS } from '@/lib/voice/recorder';

interface RecordingIndicatorProps {
  /** Loudness 0..1. */
  level: number;
  /** Whole seconds recorded so far. */
  seconds: number;
  /** The longest recording in seconds (default: the 60 s of a spoken turn). */
  limitSeconds?: number;
}

/** How much each bar follows the loudness: the middle ones most, so it looks like a voice wave. */
const BARS = [0.35, 0.6, 0.45, 0.8, 1, 0.7, 0.95, 0.75, 0.5, 0.65, 0.4, 0.3];

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** T035: shown while the speak button is held — a voice wave and the seconds against the 60 s limit. */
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
        className="flex h-8 items-center gap-1"
      >
        {BARS.map((share, index) => (
          <span
            key={index}
            className="w-1 rounded-full bg-primary transition-[height] duration-100"
            style={{ height: `${Math.max(12, Math.round(level * share * 100))}%` }}
          />
        ))}
      </div>
      <span className="tabular-nums text-muted-foreground">
        {clock(seconds)} / {clock(limit)}
      </span>
    </div>
  );
}
