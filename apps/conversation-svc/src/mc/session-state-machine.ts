import { MC_STAGES } from '@echo-lingo/contracts';
import type { McHostTurn, McStage } from '@echo-lingo/contracts';

import type { PlanSnapshot } from './plan-math';
import { ClosingState } from './states/closing.state';
import { FeedbackState } from './states/feedback.state';
import { GreetingState } from './states/greeting.state';
import { MainState } from './states/main.state';
import type { SessionState } from './states/session-state';
import { WarmUpState } from './states/warmup.state';

const STATES: ReadonlyMap<McStage, SessionState> = new Map(
  [
    new GreetingState(),
    new WarmUpState(),
    new MainState(),
    new FeedbackState(),
    new ClosingState(),
  ].map((state) => [state.stage, state]),
);

/** The stage a turn starting now runs in, with the plan as it stands then. */
export interface SettledPlan {
  stage: McStage;
  /** True when the stage differs from the stored one (the caller persists it). */
  changed: boolean;
}

/** The state object of a stage. */
export function stateFor(stage: McStage): SessionState {
  const state = STATES.get(stage);
  if (!state) throw new Error(`unknown stage ${stage}`);
  return state;
}

/**
 * The context of the State pattern: the stage a learner turn that starts at `now` runs in. Pure, so
 * it can be tested with a fake clock (research R1). Stages only go forward; at most five steps.
 */
export function settleOnTurn(plan: PlanSnapshot, now: Date): SettledPlan {
  let current = { ...plan };
  for (let step = 0; step < MC_STAGES.length; step++) {
    const next = stateFor(current.stage).exitOnTurn(current, now);
    if (next === null) break;
    current = { ...current, stage: next, stageTurns: 0 };
  }
  return { stage: current.stage, changed: current.stage !== plan.stage };
}

/** The host turn the service would accept at `now`, or null. */
export function hostTurnDue(plan: PlanSnapshot, now: Date): McHostTurn | null {
  return stateFor(plan.stage).hostTurnDue(plan, now);
}
