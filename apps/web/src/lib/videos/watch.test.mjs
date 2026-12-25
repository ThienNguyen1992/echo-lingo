// T039 (feature 006): which cards may report a watch, and one report per card.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createWatchOnce, mayReportWatch } from './watch.ts';

describe('mayReportWatch', () => {
  const ready = { played: true, followedUp: false, messageId: 'm1' };

  it('allows a played card of a stored message with no question yet', () => {
    assert.equal(mayReportWatch(ready), true);
  });

  it('refuses a card that was never played', () => {
    assert.equal(mayReportWatch({ ...ready, played: false }), false);
  });

  it('refuses a card that already had its question', () => {
    assert.equal(mayReportWatch({ ...ready, followedUp: true }), false);
  });

  it('refuses a card whose message is not stored yet', () => {
    assert.equal(mayReportWatch({ ...ready, messageId: undefined }), false);
    assert.equal(mayReportWatch({ ...ready, messageId: '' }), false);
  });
});

describe('createWatchOnce', () => {
  it('sends on the first call only, whichever of the end or the button comes first', () => {
    let sent = 0;
    const report = createWatchOnce(() => (sent += 1));
    assert.equal(report(), true);
    assert.equal(report(), false);
    assert.equal(report(), false);
    assert.equal(sent, 1);
  });

  it('is independent per card', () => {
    let sent = 0;
    const first = createWatchOnce(() => (sent += 1));
    const second = createWatchOnce(() => (sent += 1));
    first();
    second();
    assert.equal(sent, 2);
  });
});
