import { Injectable } from '@nestjs/common';

import type { CorrectionPolicy, PolicyDecision, PolicyInput } from './correction-policy';

/**
 * Fluency First: the partner never interrupts, so no card is ever shown, whatever the mistakes.
 * Every mistake is still analysed and saved (`cardShown` false) for the end-of-session report
 * (spec FR-013, FR-019). `hiddenCount` stays 0: nothing here was held back by a limit, so nothing
 * is reported to the learner.
 */
@Injectable()
export class FluencyFirstPolicy implements CorrectionPolicy {
  readonly mode = 'fluency_first' as const;
  readonly maxDoubts = 0;

  // The input is not looked at: no mistake ever gets a card in this mode.
  decide(_input: PolicyInput): PolicyDecision {
    return { shown: [], hiddenCount: 0 };
  }
}
