// T052 (feature 007, US2): the step indicator's logic.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  advanceDisabled,
  currentStep,
  markOf,
  pinnedPictures,
  shownStep,
  STEP_LABELS,
} from './steps.ts';

const STOCK = { id: 'c1', kind: 'stock', kept: true };
const UPLOAD = { id: 'c2', kind: 'upload', kept: false };
const partner = (id, imageStep, extra = {}) => ({
  id,
  author: 'partner',
  state: 'complete',
  imageStep,
  images: [],
  ...extra,
});
const learner = (id) => ({ id, author: 'learner', state: 'complete', imageStep: null, images: [] });

describe('STEP_LABELS', () => {
  it('names the three steps and the closing, in Vietnamese', () => {
    assert.deepEqual(
      STEP_LABELS.map((entry) => entry.label),
      ['Mô tả', 'Đoán', 'Ý kiến', 'Kết thúc'],
    );
    assert.deepEqual(
      STEP_LABELS.map((entry) => entry.step),
      [1, 2, 3, 4],
    );
  });
});

describe('currentStep', () => {
  it('is the step of the newest complete partner message that has one', () => {
    assert.equal(
      currentStep([partner('p1', 1), learner('l1'), partner('p2', 2), learner('l2')]),
      2,
    );
  });
  it('is null outside an Image talk and ignores a stopped message', () => {
    assert.equal(currentStep([partner('p1', null), learner('l1')]), null);
    assert.equal(currentStep([partner('p1', 1), partner('p2', 2, { state: 'stopped' })]), 1);
    assert.equal(currentStep([]), null);
  });
});

describe('markOf', () => {
  it('marks earlier steps done, the current one, and later ones to come', () => {
    assert.deepEqual(
      [1, 2, 3, 4].map((step) => markOf(step, 2)),
      ['done', 'current', 'todo', 'todo'],
    );
    assert.deepEqual(
      [1, 2, 3, 4].map((step) => markOf(step, 4)),
      ['done', 'done', 'done', 'current'],
    );
  });
});

describe('shownStep', () => {
  it('is the stored step unless Sang bước tiếp was pressed and the reply is still coming', () => {
    assert.equal(shownStep(2, null, true), 2);
    assert.equal(shownStep(2, 2, true), 3);
    assert.equal(shownStep(2, 2, false), 2);
  });
  it('never goes past the closing and never back', () => {
    assert.equal(shownStep(4, 4, true), 4);
    assert.equal(shownStep(3, 3, true), 4);
    assert.equal(shownStep(3, 1, true), 3);
  });
});

describe('advanceDisabled', () => {
  it('is enabled only before the closing, with the partner done and the talk open', () => {
    assert.equal(advanceDisabled(2, 'ready', false), false);
    assert.equal(advanceDisabled(4, 'ready', false), true);
    assert.equal(advanceDisabled(2, 'replying', false), true);
    assert.equal(advanceDisabled(2, 'ready', true), true);
  });
});

describe('pinnedPictures', () => {
  it('is the pictures being shown now, else those of the newest message that has some', () => {
    const live = [{ id: 'live', kind: 'stock', kept: true }];
    const messages = [partner('p1', 1, { images: [STOCK] }), learner('l1'), partner('p2', 2)];
    assert.deepEqual(pinnedPictures(messages, live), { id: null, cards: live });
    assert.deepEqual(pinnedPictures(messages, []), { id: 'p1', cards: [STOCK] });
  });
  it('pins the learner’s own photo while it is newer than the stock pictures, and the stock one after', () => {
    const own = learner('l1');
    own.images = [UPLOAD];
    const before = [partner('p1', 1, { images: [STOCK] }), own];
    assert.deepEqual(pinnedPictures(before, []), { id: 'l1', cards: [UPLOAD] });
    const after = [...before, partner('p2', 1, { images: [STOCK] })];
    assert.deepEqual(pinnedPictures(after, []), { id: 'p2', cards: [STOCK] });
  });
  it('is nothing when no stock picture was shown, a mark under a partner message does not pin', () => {
    assert.deepEqual(pinnedPictures([partner('p1', 1), learner('l1')], []), {
      id: null,
      cards: [],
    });
    assert.deepEqual(pinnedPictures([partner('p1', 1, { images: [UPLOAD] })], []), {
      id: null,
      cards: [],
    });
  });
});
