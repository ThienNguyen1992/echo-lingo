'use client';

import { SKIP_WARMUP_LABEL } from '@/lib/mc/stage-copy';

/** Feature 009 (US1): "Bỏ qua khởi động", shown only in the greeting and the warm-up. */
export function SkipWarmupButton({ onSkip, disabled }: { onSkip: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onSkip}
      disabled={disabled}
      className="rounded-lg border bg-card px-3 py-1 text-xs font-medium hover:bg-accent disabled:opacity-50"
    >
      {SKIP_WARMUP_LABEL}
    </button>
  );
}
