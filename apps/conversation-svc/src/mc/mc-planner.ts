import { MC_STAGES } from '@echo-lingo/contracts';
import type { McStage, SessionPlan } from '@echo-lingo/contracts';

import type { SessionRecord } from '../persistence/records';

import { endsAt } from './plan-math';
import type { PlanSnapshot } from './plan-math';
import { hostTurnDue } from './session-state-machine';

/** The plan of a session record, or null for a session from before the plan (no stages). */
export function planSnapshot(session: SessionRecord): PlanSnapshot | null {
  return session.plan ? { ...session.plan, startedAt: session.startedAt } : null;
}

/**
 * The plan as the page sees it (data-model.md "Derived"): the stored stage, the deadline, and which
 * host turn is due at `now`. An ended session has none due. `practice` is filled by the turn
 * steps once the closing stage is near (T013); here it is null.
 */
export function toSessionPlan(
  session: SessionRecord,
  now: Date,
  practice: SessionPlan['practice'] = null,
): SessionPlan | null {
  const plan = planSnapshot(session);
  if (!plan) return null;
  return {
    lengthMin: plan.lengthMin,
    role: plan.partnerRole,
    stage: plan.stage,
    stageIndex: MC_STAGES.indexOf(plan.stage as McStage),
    stageTurns: plan.stageTurns,
    stageStartedAt: plan.stageStartedAt.toISOString(),
    startedAt: session.startedAt.toISOString(),
    endsAt: endsAt(plan).toISOString(),
    warmupSkipped: plan.warmupSkipped,
    hostTurnDue: session.status === 'open' ? hostTurnDue(plan, now) : null,
    practice,
  };
}
