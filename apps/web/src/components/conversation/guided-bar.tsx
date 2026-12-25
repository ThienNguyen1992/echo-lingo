'use client';

import { Countdown } from '@/components/conversation/countdown';
import { SkipWarmupButton } from '@/components/conversation/skip-warmup-button';
import { StageBar } from '@/components/conversation/stage-bar';
import type { ConversationSocket } from '@/lib/conversation/use-conversation-socket';
import { canSkipWarmup } from '@/lib/mc/stage-copy';
import { useHostTurn } from '@/lib/mc/use-host-turn';

/**
 * Feature 009: the strip above the messages of a guided session: the five steps, the time left and the
 * skip button. A session from before the plan has none (FR-019). It also lets the host speak when the
 * learner stays silent at the end.
 */
export function GuidedBar({ socket, ended }: { socket: ConversationSocket; ended: boolean }) {
  const { state, skipWarmup } = socket;
  useHostTurn(socket);
  const { plan } = state;
  if (!plan) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-testid="guided-bar">
      <StageBar plan={plan} />
      <div className="ml-auto flex items-center gap-3">
        {canSkipWarmup(plan, ended) && (
          <SkipWarmupButton onSkip={skipWarmup} disabled={state.status === 'connecting'} />
        )}
        <Countdown plan={plan} skewMs={state.planSkew} stopped={ended} />
      </div>
    </div>
  );
}
