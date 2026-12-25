import { MC_WRAP_UP_RESERVE_SEC } from '@echo-lingo/contracts';

import type { SessionPlanRecord } from '../persistence/records';

/** A plan together with the time the session started (the countdown runs from it). */
export type PlanSnapshot = SessionPlanRecord & { startedAt: Date };

/** When the whole session ends: its start plus the chosen length (data-model.md "Derived"). */
export function endsAt({ startedAt, lengthMin }: PlanSnapshot): Date {
  return new Date(startedAt.getTime() + lengthMin * 60_000);
}

/** From this time on only the wrap-up (feedback, closing) is left (research R2). */
export function wrapUpAt(plan: PlanSnapshot): Date {
  return new Date(endsAt(plan).getTime() - MC_WRAP_UP_RESERVE_SEC * 1000);
}

export function isWrapUp(plan: PlanSnapshot, now: Date): boolean {
  return now.getTime() >= wrapUpAt(plan).getTime();
}
