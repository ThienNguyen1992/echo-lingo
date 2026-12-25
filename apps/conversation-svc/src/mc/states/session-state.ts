import type { McHostTurn, McStage } from '@echo-lingo/contracts';

import type { PlanSnapshot } from '../plan-math';

/**
 * State pattern (https://refactoring.guru/design-patterns/state): one stage of a guided session.
 * A state knows its own prompt part and when it hands over; it never reads text. The machine in
 * `session-state-machine.ts` asks the current state, so adding a stage means adding a class.
 */
export abstract class SessionState {
  abstract readonly stage: McStage;
  /** Name of the prompt part (`apps/conversation-svc/prompts/<name>.v14.md`) added for this stage. */
  abstract readonly promptPart: string;

  /**
   * The stage a turn that starts now runs in, if this one is over; null = stay. Called when a turn
   * starts (a learner message or a host turn), never on a timer.
   */
  abstract exitOnTurn(plan: PlanSnapshot, now: Date): McStage | null;

  /** The host turn the service would accept now in this stage, or null. */
  hostTurnDue(_plan: PlanSnapshot, _now: Date): McHostTurn | null {
    return null;
  }
}
