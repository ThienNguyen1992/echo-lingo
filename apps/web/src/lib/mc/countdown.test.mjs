// T020 (feature 009): the countdown reads the service's clock, not the page's.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockSkewMs, formatClock, remainingMs } from './countdown.ts';

const plan = { endsAt: '2026-12-21T10:10:00.000Z' };
const at = (iso) => Date.parse(iso);

describe('countdown', () => {
  it('takes the skew from the service time received', () => {
    // The page's clock is 30 s behind the service.
    assert.equal(clockSkewMs('2026-12-21T10:00:30.000Z', at('2026-12-21T10:00:00.000Z')), 30_000);
    assert.equal(clockSkewMs('not a date', 5), 0);
  });

  it('counts the time left by the service clock', () => {
    const skew = 30_000;
    assert.equal(remainingMs(plan, skew, at('2026-12-21T10:00:00.000Z')), 570_000);
    assert.equal(remainingMs(plan, 0, at('2026-12-21T10:00:00.000Z')), 600_000);
  });

  it('never goes below zero', () => {
    assert.equal(remainingMs(plan, 0, at('2026-12-21T10:11:00.000Z')), 0);
  });

  it('formats m:ss, rounding up so 0:00 means time is up', () => {
    assert.equal(formatClock(600_000), '10:00');
    assert.equal(formatClock(59_001), '1:00');
    assert.equal(formatClock(61_000), '1:01');
    assert.equal(formatClock(9_000), '0:09');
    assert.equal(formatClock(1), '0:01');
    assert.equal(formatClock(0), '0:00');
    assert.equal(formatClock(-5), '0:00');
  });
});
