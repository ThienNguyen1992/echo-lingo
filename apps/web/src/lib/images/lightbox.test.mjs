// T027 (feature 007): which picture is enlarged.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { close, enlarge, keepIfPresent, LIGHTBOX_CLOSED } from './lightbox.ts';

describe('lightbox', () => {
  it('starts closed and enlarges one picture at a time', () => {
    assert.deepEqual(LIGHTBOX_CLOSED, { openId: null });
    const first = enlarge(LIGHTBOX_CLOSED, 'a');
    assert.deepEqual(first, { openId: 'a' });
    assert.deepEqual(enlarge(first, 'b'), { openId: 'b' });
  });

  it('closes', () => {
    assert.deepEqual(close(), LIGHTBOX_CLOSED);
  });

  it('drops a picture that is no longer on the page', () => {
    const open = enlarge(LIGHTBOX_CLOSED, 'a');
    assert.equal(keepIfPresent(open, ['a', 'b']), open);
    assert.deepEqual(keepIfPresent(open, ['b']), LIGHTBOX_CLOSED);
    assert.equal(keepIfPresent(LIGHTBOX_CLOSED, []), LIGHTBOX_CLOSED);
  });
});
