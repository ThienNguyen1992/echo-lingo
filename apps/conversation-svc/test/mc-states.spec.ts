import { MC_STAGES } from '@echo-lingo/contracts';

import { stateFor } from '../src/mc/session-state-machine';

// T007 (feature 009): the State classes.

describe('stage states', () => {
  it('has one state per stage, each with its own prompt part', () => {
    const parts = MC_STAGES.map((stage) => {
      const state = stateFor(stage);
      expect(state.stage).toBe(stage);
      return state.promptPart;
    });
    expect(parts).toEqual([
      'stage-greeting',
      'stage-warmup',
      'stage-main',
      'stage-feedback',
      'stage-closing',
    ]);
    expect(new Set(parts).size).toBe(MC_STAGES.length);
  });
});
