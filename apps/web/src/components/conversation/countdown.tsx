'use client';

import type { SessionPlan } from '@echo-lingo/contracts';
import { Timer } from 'lucide-react';
import { useEffect, useState } from 'react';

import { formatClock, remainingMs } from '@/lib/mc/countdown';
import { COUNTDOWN_LABEL } from '@/lib/mc/stage-copy';

/**
 * Feature 009 (US1): the time left in the session, by the service's clock (the page's clock is corrected
 * by the skew of the last `mc:state`). It stops when the session has ended. The page never ends a session
 * when it reaches 0:00; the service decides the stage.
 */
export function Countdown({
  plan,
  skewMs,
  stopped,
}: {
  plan: Pick<SessionPlan, 'endsAt'>;
  skewMs: number;
  stopped: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stopped) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [stopped]);
  const left = remainingMs(plan, skewMs, now);
  return (
    <p className="flex items-center gap-1 text-sm tabular-nums" aria-label={COUNTDOWN_LABEL}>
      <Timer className="size-4" aria-hidden />
      <time data-testid="countdown">{formatClock(left)}</time>
    </p>
  );
}
