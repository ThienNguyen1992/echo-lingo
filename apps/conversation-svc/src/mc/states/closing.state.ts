import type { McStage } from '@echo-lingo/contracts';

import { SessionState } from './session-state';

/** The goodbye; its reply ends the session (`AutoEndStep`), so there is no stage after it. */
export class ClosingState extends SessionState {
  readonly stage = 'closing';
  readonly promptPart = 'stage-closing';

  exitOnTurn(): McStage | null {
    return null;
  }
}
