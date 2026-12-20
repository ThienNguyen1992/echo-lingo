import { MC_WARMUP_REPLIES } from '@echo-lingo/contracts';
import type { McHostTurn, McStage } from '@echo-lingo/contracts';

import { isWrapUp } from '../plan-math';
import type { PlanSnapshot } from '../plan-math';

import { SessionState } from './session-state';

/** Two easy questions; over after `MC_WARMUP_REPLIES` replies, or when only the wrap-up is left. */
export class WarmUpState extends SessionState {
  readonly stage = 'warmup';
  readonly promptPart = 'stage-warmup';

  exitOnTurn(plan: PlanSnapshot, now: Date): McStage | null {
    if (isWrapUp(plan, now)) return 'feedback';
    if (plan.warmupSkipped || plan.stageTurns >= MC_WARMUP_REPLIES) return 'main';
    return null;
  }

  override hostTurnDue(plan: PlanSnapshot, now: Date): McHostTurn | null {
    return isWrapUp(plan, now) ? 'feedback' : null;
  }
}
