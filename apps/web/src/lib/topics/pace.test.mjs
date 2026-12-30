import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { finishDay } from './pace.ts';

describe('finishDay', () => {
  const today = new Date(2026, 11, 29, 12);

  it('counts whole weeks, a started week too', () => {
    assert.equal(finishDay(3, 3, today), '05/01/2027');
    assert.equal(finishDay(4, 3, today), '12/01/2027');
  });

  it('has no day when nothing is left', () => assert.equal(finishDay(0, 3, today), null));
});
