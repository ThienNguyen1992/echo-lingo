// T040 (feature 007): which message offers "Ảnh khác", and when it can be pressed.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ANOTHER_LABEL,
  ANOTHER_REQUEST,
  anotherDisabled,
  latestPictureMessageId,
} from './another.ts';

const STOCK = { id: 'c1', kind: 'stock', kept: true };
const UPLOAD = { id: 'c2', kind: 'upload', kept: false };
const msg = (id, author, images = []) => ({ id, author, images });

describe('words', () => {
  it('is the label of the button and the fixed English request', () => {
    assert.equal(ANOTHER_LABEL, 'Ảnh khác');
    assert.equal(ANOTHER_REQUEST, 'Could you show me another picture, please?');
  });
});

describe('latestPictureMessageId', () => {
  it('is the newest partner message with a real photo', () => {
    const messages = [
      msg('p1', 'partner', [STOCK]),
      msg('l1', 'learner'),
      msg('p2', 'partner', [STOCK]),
      msg('l2', 'learner'),
      msg('p3', 'partner'),
    ];
    assert.equal(latestPictureMessageId(messages), 'p2');
  });

  it('is null without a picture, and ignores uploads and learner messages', () => {
    assert.equal(latestPictureMessageId([]), null);
    assert.equal(
      latestPictureMessageId([msg('p1', 'partner'), msg('l1', 'learner', [STOCK])]),
      null,
    );
    assert.equal(latestPictureMessageId([msg('p1', 'partner', [UPLOAD])]), null);
  });
});

describe('anotherDisabled', () => {
  it('is enabled only when the partner is done and the conversation is open', () => {
    assert.equal(anotherDisabled('ready', false), false);
    assert.equal(anotherDisabled('replying', false), true);
    assert.equal(anotherDisabled('connecting', false), true);
    assert.equal(anotherDisabled('ready', true), true);
  });
});
