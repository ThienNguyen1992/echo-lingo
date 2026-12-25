import type { McHostTurn, McStage } from '@echo-lingo/contracts';

import { isWrapUp } from '../plan-math';
import type { PlanSnapshot } from '../plan-math';

import { SessionState } from './session-state';

/** The conversation itself; over when only the last minute of the chosen length is left. */
export class MainState extends SessionState {
  readonly stage = 'main';
  readonly promptPart = 'stage-main';

  exitOnTurn(plan: PlanSnapshot, now: Date): McStage | null {
    return isWrapUp(plan, now) ? 'feedback' : null;
  }

  override hostTurnDue(plan: PlanSnapshot, now: Date): McHostTurn | null {
    return isWrapUp(plan, now) ? 'feedback' : null;
  }
}
