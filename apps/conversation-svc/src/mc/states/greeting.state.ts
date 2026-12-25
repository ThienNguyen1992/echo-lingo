import type { McStage } from '@echo-lingo/contracts';

import type { PlanSnapshot } from '../plan-math';

import { SessionState } from './session-state';

/** The opener: over when the learner's first turn arrives; the warm-up may have been skipped. */
export class GreetingState extends SessionState {
  readonly stage = 'greeting';
  readonly promptPart = 'stage-greeting';

  exitOnTurn(plan: PlanSnapshot): McStage {
    return plan.warmupSkipped ? 'main' : 'warmup';
  }
}
