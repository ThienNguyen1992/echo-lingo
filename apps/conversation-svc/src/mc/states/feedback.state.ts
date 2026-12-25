import type { McHostTurn, McStage } from '@echo-lingo/contracts';

import type { PlanSnapshot } from '../plan-math';

import { SessionState } from './session-state';

/** One spoken feedback reply; once it is stored, the next turn (learner or host) is the closing. */
export class FeedbackState extends SessionState {
  readonly stage = 'feedback';
  readonly promptPart = 'stage-feedback';

  exitOnTurn(plan: PlanSnapshot): McStage | null {
    return plan.stageTurns >= 1 ? 'closing' : null;
  }

  override hostTurnDue(plan: PlanSnapshot): McHostTurn | null {
    return plan.stageTurns >= 1 ? 'closing' : null;
  }
}
