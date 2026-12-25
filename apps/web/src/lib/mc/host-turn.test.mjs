// T020 (feature 009): when the page asks the host to speak for a silent learner.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HOST_QUIET_MS, HOST_RETRY_MS, hostTurnKey, shouldAskHost } from './host-turn.ts';

const base = {
  due: 'feedback',
  key: 'main:2:feedback',
  ended: false,
  quiet: true,
  quietMs: HOST_QUIET_MS,
  asked: null,
  now: 100_000,
};

describe('hostTurnKey', () => {
  it('differs for another stage, another count or another turn', () => {
    const a = hostTurnKey({ stage: 'main', stageTurns: 2 }, 'feedback');
    assert.equal(a, 'main:2:feedback');
    assert.notEqual(a, hostTurnKey({ stage: 'feedback', stageTurns: 1 }, 'closing'));
    assert.notEqual(a, hostTurnKey({ stage: 'main', stageTurns: 3 }, 'feedback'));
  });
});

describe('shouldAskHost', () => {
  it('asks once it is due and the learner has been quiet for 4 s', () => {
    assert.equal(HOST_QUIET_MS, 4000);
    assert.equal(shouldAskHost(base), true);
  });

  it('waits while the quiet time is shorter, or something is being said', () => {
    assert.equal(shouldAskHost({ ...base, quietMs: 3999 }), false);
    assert.equal(shouldAskHost({ ...base, quiet: false }), false);
  });

  it('never asks when nothing is due or the session ended', () => {
    assert.equal(shouldAskHost({ ...base, due: null }), false);
    assert.equal(shouldAskHost({ ...base, ended: true }), false);
  });

  it('asks once per state, and again after a refused ask has waited 10 s', () => {
    const asked = { key: base.key, at: 95_000 };
    assert.equal(shouldAskHost({ ...base, asked }), false);
    assert.equal(shouldAskHost({ ...base, asked, now: 95_000 + HOST_RETRY_MS }), true);
    // another state of the plan is a new ask at once
    assert.equal(shouldAskHost({ ...base, asked: { key: 'other', at: 99_000 } }), true);
  });
});
