import type { McHostTurn, SessionPlan } from '@echo-lingo/contracts';

/** Feature 009: the learner must have been quiet this long before the host speaks for them. */
export const HOST_QUIET_MS = 4000;
/** A host turn the service refused (its clock says "not yet") may be asked for again after this. */
export const HOST_RETRY_MS = 10_000;

/** What was asked last: for which state of the plan, and when. */
export interface HostAsk {
  key: string;
  at: number;
}

/** One key per state of the plan that can ask for a host turn: the same state is asked once. */
export function hostTurnKey(
  plan: Pick<SessionPlan, 'stage' | 'stageTurns'>,
  due: McHostTurn,
): string {
  return `${plan.stage}:${plan.stageTurns}:${due}`;
}

export interface HostTurnInput {
  due: McHostTurn | null;
  key: string;
  ended: boolean;
  /** The screen is ready: connected, no reply running, nothing being said. */
  quiet: boolean;
  /** How long it has been quiet. */
  quietMs: number;
  asked: HostAsk | null;
  now: number;
}

/** True when the page should ask the host to speak now; the service still checks its own clock. */
export function shouldAskHost(input: HostTurnInput): boolean {
  if (!input.due || input.ended || !input.quiet || input.quietMs < HOST_QUIET_MS) return false;
  const { asked } = input;
  return !(asked && asked.key === input.key && input.now - asked.at < HOST_RETRY_MS);
}
